import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

let replSet = null;
const disposableMongoUri = process.env.UX12_DISPOSABLE_MONGODB_URI;
const fix04aInternalMongoEnabled = process.env.FIX04A_E2E_INTERNAL === "true"
  && process.env.FIX04A_E2E_PROJECT === "cretevalley-fix04a"
  && process.env.E2E_ISOLATED_STACK === "true"
  && process.env.MONGODB_URI === "mongodb://mongo-e2e:27017/?replicaSet=rs0"
  && process.env.MONGODB_DB_NAME === "cretevalley_e2e";

const isConnected = () => mongoose.connection.readyState === 1;

export const connectTestDatabase = async () => {
  if (fix04aInternalMongoEnabled) {
    if (!isConnected()) {
      await mongoose.connect(process.env.MONGODB_URI, {
        dbName: process.env.MONGODB_DB_NAME,
        serverSelectionTimeoutMS: 10_000,
      });
    }
    return;
  }

  if (disposableMongoUri) {
    const target = new URL(disposableMongoUri);
    if (
      target.protocol !== "mongodb:"
      || target.hostname !== "127.0.0.1"
      || target.port !== "27018"
      || target.pathname !== "/cretevalley_backend_tests"
      || target.username
      || target.password
      || target.searchParams.get("replicaSet") !== "rs0"
      || target.searchParams.get("directConnection") !== "true"
    ) {
      throw new Error("The disposable MongoDB test URI must target the isolated loopback test database.");
    }
    if (!isConnected()) {
      await mongoose.connect(disposableMongoUri, {
        dbName: "cretevalley_backend_tests",
        serverSelectionTimeoutMS: 10_000,
      });
    }
    return;
  }

  if (!replSet) {
    replSet = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: "wiredTiger",
      },
    });
  }

  if (isConnected()) {
    return;
  }

  await mongoose.connect(replSet.getUri(), {
    dbName: "cretevalley_backend_tests",
  });
};

export const clearTestDatabase = async () => {
  if (!isConnected()) {
    return;
  }

  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({})
    )
  );
};

export const disconnectTestDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
};

export const setupMongoDbTestHooks = () => {
  beforeAll(async () => {
    await connectTestDatabase();
  });

  afterEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });
};
