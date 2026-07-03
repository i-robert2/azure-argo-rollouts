# Azure — Argo Rollouts progressive delivery (analysis-gated canary)

Ships new versions as a **metrics-gated canary** instead of "apply and pray." **Argo Rollouts** shifts traffic in weighted steps through **ingress-nginx**, queries **Prometheus** for the canary's live success-rate at each step, **auto-promotes** when the SLO holds, and **auto-rolls-back in seconds** when a bad version breaks it — no human in the loop.

> Built as a hands-on learning project. Deployed for real on AKS (swedencentral), verified end-to-end (a healthy version auto-promoted through every weight step; a deliberately-broken version was auto-aborted and rolled back to stable within seconds), then torn down. This is the deployment-sophistication layer that GitOps alone doesn't demonstrate.

---

## Architecture

```mermaid
flowchart TB
  Dev[kubectl argo rollouts set image] --> RO[Argo Rollouts controller]

  subgraph AKS
    RO -->|manages| STABLE[stable ReplicaSet]
    RO -->|canary| CAN[canary ReplicaSet]
    NGINX[ingress-nginx<br/>weighted split] --> STABLE
    NGINX --> CAN
    CAN -->|/metrics scraped| PROM[(Prometheus)]
    RO -->|AnalysisRun: canary success-rate| PROM
  end

  Users((traffic)) --> NGINX
  PROM -->|>= 0.90 -> promote| RO
  PROM -->|< 0.90 -> abort + rollback| RO
```

---

## How it works

| Piece | Role |
|---|---|
| **`Rollout`** (not a Deployment) | Canary strategy with steps `20 → analysis → 50 → analysis → 100` |
| **ingress-nginx traffic routing** | Real HTTP-weighted split between stable and canary services |
| **ServiceMonitor (canary-scoped)** | Prometheus scrapes **only canary pods**, so a bad canary reads ~0 % success regardless of weight |
| **`AnalysisTemplate`** | PromQL success-rate; `successCondition >= 0.90`, `failureLimit: 1` |
| **Argo Rollouts controller** | Advances or aborts the canary based on the AnalysisRun result |

---

## What gets created

- **Terraform**: RG, **AKS** (2× `Standard_B2s_v2`, overlay CNI), **ACR** (Basic) with `AcrPull` for the cluster.
- **Platform (Helm)**: ingress-nginx, kube-prometheus-stack (Prometheus only), Argo Rollouts controller.
- **App**: a tiny Node/`prom-client` demo whose `BAD=true` build serves `500`s while staying Ready (so the canary receives traffic and analysis catches it).
- **Manifests**: `Rollout`, `AnalysisTemplate`, stable/canary Services, canary-scoped `ServiceMonitor`, ingress.

---

## Repository layout

```
terraform/     RG + AKS + ACR (Basic) + AcrPull
app/           Node + prom-client demo (VERSION / BAD env, /metrics, /healthz)
k8s/
  services.yaml       demo-stable + demo-canary (Argo-managed selectors)
  rollout.yaml        canary strategy + weight steps + inline analysis
  analysis.yaml       Prometheus success-rate AnalysisTemplate
  servicemonitor.yaml scrapes ONLY canary pods
  ingress.yaml        stable ingress (Argo creates the canary ingress)
docs/DRILL.md  measured auto-promote + auto-rollback outcomes
```

---

## Setup

```powershell
cd terraform
terraform init -backend-config=backend.hcl   # key = o5.tfstate
terraform apply
az aks get-credentials -n aks-o5-dev-sdc-001 -g rg-o5-dev-sdc-001 --overwrite-existing

# platform
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx -n ingress-nginx --create-namespace --wait
helm upgrade --install kps prometheus-community/kube-prometheus-stack -n monitoring --create-namespace `
  --set grafana.enabled=false --set alertmanager.enabled=false `
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false --wait
helm upgrade --install argo-rollouts argo/argo-rollouts -n argo-rollouts --create-namespace --wait

# app image
az acr build --registry <acr> --image demo:v1 ./app

# manifests (set IMAGE + ingress HOST first), then:
kubectl apply -f k8s/
```

---

## The two drills

**Auto-promote (healthy):**
```powershell
kubectl argo rollouts set image demo demo=<acr>/demo:v2
kubectl argo rollouts get rollout demo --watch      # 20 -> analysis pass -> 50 -> 100 -> Healthy
```

**Auto-rollback (broken):**
```powershell
kubectl argo rollouts set image demo demo=<acr>/demo:v3-bad   # BAD=true, serves 500s
kubectl argo rollouts get rollout demo --watch      # analysis FAILS at 20% -> auto-abort -> stable
```

Measured outcomes in [docs/DRILL.md](docs/DRILL.md).

---

## Security / best practices

- **Metrics-gated promotion** — no version reaches 100 % without passing an SLO check on live canary traffic.
- **Canary-scoped analysis** — the query measures only canary pods, so the verdict isn't diluted by healthy stable traffic.
- **Ready ≠ correct** — the bad build stays Ready on purpose; readiness probes can't catch a version that returns 500s, but analysis can.
- **No registry admin** — ACR admin disabled; the cluster pulls via managed identity (`AcrPull`).

---

## Real-world scenarios where this pattern applies

- **Risky releases** (schema changes, dependency bumps) shipped behind an automated safety net.
- **SLO-driven delivery** — deployments that respect error-budget policy, not just green pipelines.
- **GitOps maturity** — in production the `Rollout` + `AnalysisTemplate` live in the Argo CD repo; Argo CD syncs them and Argo Rollouts executes the progressive delivery.

---

## Cost

Everything runs on one small AKS cluster and is destroyed the same session — **~€2–3 one-off**, ~€0 standing. `terraform destroy` removes it all.

---

## License

MIT — see [LICENSE](LICENSE).
