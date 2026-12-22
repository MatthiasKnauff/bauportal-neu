#!/usr/bin/env bash
# Schreibt die fertige docker-compose.yml in den Zweig deploy-<ziel>.
# Portainer beobachtet diesen Zweig und aktualisiert den Stack von selbst.
set -euo pipefail
ZIEL="$1"
IMAGE="$2"
BRANCH="deploy-${ZIEL}"
OUT="${RUNNER_TEMP:-/tmp}/docker-compose.yml"

# Adresse des Bauportals (Links in Mails): Testserver bzw. Produktion – im Portainer-Stack mit BAUPORTAL_URL überschreibbar
case "$ZIEL" in prod) ADRESSE="https://bauportal.gk3-architektur.de" ;; *) ADRESSE="https://bauportal-test.gk3-architektur.de" ;; esac
# Name der Container (Wunsch 05.12.2026): schlicht „bauportal“ bzw. „bauportal-test“, die Dienste mit Endung (bauportal-db …)
case "$ZIEL" in prod) NAME="bauportal" ;; *) NAME="bauportal-test" ;; esac
# Image der Datenbank: auf dem Testserver mit PostGIS (22.12.2026), auf der Produktion das bisherige – bis Matthias die Umstellung dort freigibt
case "$ZIEL" in prod) DB_IMAGE="postgres:18-alpine" ;; *) DB_IMAGE="postgis/postgis:18-3.6-alpine" ;; esac
# __IMAGE__ = Image mit Tag, __IMAGE_BASE__ / __TAG__ = einzeln (für weitere Images: __IMAGE_BASE__-name:__TAG__)
sed -e "s|__IMAGE__|${IMAGE}|g" -e "s|__IMAGE_BASE__|${IMAGE%:*}|g" -e "s|__TAG__|${IMAGE##*:}|g" \
    -e "s|__NAME__|${NAME}|g" -e "s|__APP_ENV__|${ZIEL}|g" -e "s|__ADRESSE__|${ADRESSE}|g" -e "s|__DB_IMAGE__|${DB_IMAGE}|g" deploy/compose.template.yml > "$OUT"
# Partnerportal (Entscheidung 06.12.2026: ein Repo): dasselbe Image, eigener Stack aus partnerportal.yml in diesem Zweig
case "$ZIEL" in prod) PADRESSE="https://partnerportal.gk3-architektur.de" ;; *) PADRESSE="https://partnerportal-test.gk3-architektur.de" ;; esac
POUT="${RUNNER_TEMP:-/tmp}/partnerportal.yml"
sed -e "s|__IMAGE__|${IMAGE}|g" -e "s|__IMAGE_BASE__|${IMAGE%:*}|g" -e "s|__TAG__|${IMAGE##*:}|g" \
    -e "s|__APP_ENV__|${ZIEL}|g" -e "s|__ADRESSE__|${PADRESSE}|g" deploy/partnerportal.template.yml > "$POUT"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  git fetch origin "$BRANCH"
  git checkout -f -B "$BRANCH" "origin/$BRANCH"
else
  git checkout -f --orphan "$BRANCH"
  git rm -rf --quiet . || true
  git clean -fdq
fi

cp "$OUT" docker-compose.yml
cp "$POUT" partnerportal.yml
cat > README.md <<EOF
# ${BRANCH}

Automatisch erzeugt von der Pipeline – nicht von Hand ändern.
Portainer beobachtet diesen Zweig und aktualisiert den Stack, sobald sich hier etwas ändert.
Änderungen an der Compose-Datei bitte in \`main\` unter \`deploy/compose.template.yml\` vornehmen.
\`partnerportal.yml\` ist der Stack des Partnerportals (Vorlage \`deploy/partnerportal.template.yml\`).
EOF
git add docker-compose.yml partnerportal.yml README.md
if git diff --cached --quiet; then
  echo "Keine Änderung für ${BRANCH}"
else
  git commit -q -m "${ZIEL}: ${IMAGE##*:}"
fi
git push -q origin "$BRANCH"
echo "${BRANCH} -> ${IMAGE}"
