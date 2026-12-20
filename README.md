# Crete Valley DSS

A decision support system for comparing alternatives when several criteria and experts are involved. An issue administrator sets up the alternatives, a tree of criteria and the evaluation scales. Experts enter their assessments and criteria weights. The selected decision model then produces a result, with a consensus phase when the workflow calls for one.

The system supports direct and pairwise evaluations. The model service includes TOPSIS, fuzzy TOPSIS, ARAS, BORDA and the Herrera-Viedma consensus model, among others.

| Component | Role |
| --- | --- |
| [Frontend](Frontend) | React and Material UI interface for configuring issues and collecting evaluations. |
| [Backend](Backend) | Express API for identity, issue workflows, notifications and MongoDB persistence. |
| [DecisionModelsService](DecisionModelsService) | FastAPI service that executes decision models. |
| [ModelForge](ModelForge) | FastAPI tooling for scaffolding and previewing decision model packages. |

## Development

The [local development guide](docs/development.md) covers Docker Compose and the required environment files. The frontend runs at [localhost:5173](http://localhost:5173). See [deployment](docs/deployment.md) for a production style setup and the [finished issue contract](docs/finished-issue-contract.md) for result data. For new models, follow the [Decision Plugins and Analysis contribution guide](docs/decision-plugins-analysis.md).

## GIS integration

The DSS can bring a published map comparison from [Crete Valley GIS](https://github.com/Mario-Gijon/cretevalleygis) into an issue. **View alternatives in GIS** opens the read-only map view without putting credentials in the URL. Its back action returns to the originating Active or Finished Issues page and reopens the issue when the signed-in user still has access. See the [local integration guide](docs/gis-integration-local.md).

GIS objective values are archived as verified publication snapshots and applied per alternative–criterion cell only when their units and numeric domain are compatible. Missing or incompatible cells remain editable; the backend enforces automatic values independently of browser requests. See the GIS handoff guide for domain setup and a local demonstration checklist.
