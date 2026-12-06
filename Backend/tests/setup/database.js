import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";

let replSet = null;
const disposableMongoUri = process.env.UX12_DISPOSABLE_MONGODB_URI;

const isConnected = () => mongoose.connection.readyState === 1;

export const connectTestDatabase = async () => {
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
