# Progressive delivery drills — 2026-07-03

Cluster `aks-o5-dev-sdc-001` (swedencentral). App served through ingress-nginx at
`demo-4-166-240-201.sslip.io`, canary success-rate analysed from Prometheus
(scoped to canary pods only). Continuous background traffic ran throughout.

## Drill 1 — healthy canary auto-promotes

Triggered `demo:v1 → demo:v2` (both healthy).

| Time | Rollout state |
|---|---|
| 0 s | step 0 — `setWeight 20`, Progressing |
| 15 s | step 1 — pause, Paused |
| 68 s | step 2 — **analysis passed**, Progressing |
| 108 s | step 4 — pause, Paused |
| 134 s | step 5 — **analysis passed**, Progressing |
| 174 s | step 7 — `setWeight 100`, **Healthy** |

**Result:** canary advanced through every weight step with **zero manual input**;
both `AnalysisRun`s were `Successful` (canary success-rate = 1.0 ≥ 0.90).
Total auto-promotion time **174 s**. App served `v2` end-to-end.

## Drill 2 — broken canary auto-rolls-back

Triggered `demo:v2 → demo:v3-bad` (`BAD=true`, every request returns 500 while
`/healthz` stays 200, so the pod is Ready and *does* receive canary traffic).

| Time | Rollout state |
|---|---|
| 0 s | step 0 — `setWeight 20`, Progressing |
| 14 s | step 1 — pause, Paused |
| 72 s | step 2 — analysis running, Progressing |
| **83 s** | **analysis Failed → `abort=true`, Degraded** |

**Result:** the canary reached only **20 % weight** before the `AnalysisRun`
failed (canary success-rate ≈ 0.0 < 0.90). Argo Rollouts **auto-aborted and
rolled back**: the `v3-bad` ReplicaSet was scaled to **0**, the `v2` stable
ReplicaSet stayed at 4, and the app kept serving `v2` the entire time. **No human
in the loop; no bad version ever reached 100 %.** Abort at **~83 s** (~11 s after
analysis began).

`kubectl get analysisrun`:
```
demo-6578b4f68b-2-2   Successful   (v2 drill)
demo-6578b4f68b-2-5   Successful   (v2 drill)
demo-66b8f69875-3-2   Failed       (v3-bad drill)
```

## Why this beats manual promotion

A green pipeline proves the artifact *built*; it says nothing about how the new
version behaves under real traffic. Analysis-gated canary makes the **live error
rate** the gate: a bad version is caught within seconds at a small traffic weight
and reverted automatically, instead of being fully rolled out and paged on later.
Scoping the query to canary pods means the verdict isn't diluted by healthy
stable traffic — the bad version fails hard regardless of the weight.
