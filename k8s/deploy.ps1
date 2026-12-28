# CampusRide sur Kubernetes (Docker Desktop, cluster kubeadm)
#
# Les bases, RabbitMQ, Keycloak et Mailpit restent dans Docker Compose ;
# les 6 microservices, Eureka, la Gateway, le front et le monitoring tournent dans Kubernetes.
# Les pods joignent l'infrastructure par host.docker.internal (ports publies par Compose).
#
# Prerequis (une fois) :
#   docker compose build
#   docker compose up -d postgres mongo rabbitmq keycloak mailpit
#   docker compose stop discovery-server user-auth-service trip-service booking-service reputation-service notification-service meeting-service api-gateway frontend prometheus grafana
#
# Lancer :   powershell -ExecutionPolicy Bypass -File k8s\deploy.ps1
# Suivre :   kubectl get pods -n campusride -w
# Arreter :  kubectl delete namespace campusride

$ErrorActionPreference = "Stop"
# UTF-8 dans les tuyaux (|) : sinon Windows PowerShell 5 remplace les accents par des "?"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$ns = "campusride"

kubectl apply -f k8s/00-namespace.yaml

function Apply-ConfigMap($name, [string[]]$files) {
    $kargs = @("create", "configmap", $name, "-n", $ns, "--dry-run=client", "-o", "yaml")
    foreach ($f in $files) { $kargs += "--from-file=$f" }
    kubectl @kargs | kubectl apply -f -
}

# Monitoring : memes fichiers que Docker Compose
Apply-ConfigMap "prometheus-config" @("prometheus.yml=monitoring/prometheus.yml")
Apply-ConfigMap "grafana-datasources" @("prometheus.yml=monitoring/grafana/provisioning/datasources/prometheus.yml")
Apply-ConfigMap "grafana-dashboards-provider" @("dashboards.yml=monitoring/grafana/provisioning/dashboards/dashboards.yml")
Apply-ConfigMap "grafana-dashboards" @("campusride.json=monitoring/grafana/dashboards/campusride.json")

# Front : nginx.conf adapte au DNS de Kubernetes (au lieu du DNS de Docker 127.0.0.11)
$nginx = (Get-Content frontend/nginx.conf -Raw).Replace("127.0.0.11", "kube-dns.kube-system.svc.cluster.local").Replace("http://api-gateway:8080", "http://api-gateway.campusride.svc.cluster.local:8080")
$tmp = Join-Path $env:TEMP "campusride-default.conf"
[System.IO.File]::WriteAllText($tmp, $nginx)
Apply-ConfigMap "frontend-nginx" @("default.conf=$tmp")

# Cle Stripe (facultative) : jamais ecrite dans le depot
if (Test-Path backend/booking-service/.env) {
    kubectl create secret generic booking-stripe -n $ns --from-env-file=backend/booking-service/.env --dry-run=client -o yaml | kubectl apply -f -
}

kubectl apply -f k8s/

Write-Host ""
Write-Host "Deploiement lance. Suivre le demarrage : kubectl get pods -n campusride -w"
Write-Host "Application http://localhost:4200 | Gateway http://localhost:8080 | Eureka http://localhost:8761 | Prometheus http://localhost:9090 | Grafana http://localhost:3000"