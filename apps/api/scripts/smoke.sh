#!/usr/bin/env bash
# End-to-end API smoke test against a running local API with seeded database.
set -euo pipefail
BASE="${BASE:-http://localhost:3000/api/v1}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

login() {
  curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Password123!\"}" | jq -r '.data.tokens.accessToken'
}

ADMIN="$(login superadmin@stockpilot.demo)"
MANAGER="$(login manager.jkt@stockpilot.demo)"

api() {
  local token="$1" method="$2" path="$3" body="${4:-}"
  if [ -n "$body" ]; then
    curl -s -X "$method" "$BASE$path" -H "Authorization: Bearer $token" \
      -H 'Content-Type: application/json' -d "$body"
  else
    curl -s -X "$method" "$BASE$path" -H "Authorization: Bearer $token"
  fi
}

echo "1. Dashboard KPI"
api "$ADMIN" GET '/analytics/dashboard' | jq -e '.data.kpis.totalProducts >= 100' >/dev/null

echo "2. Reorder recommendations use real history"
api "$ADMIN" GET '/analytics/reorder-recommendations' | jq -e '.data.totalRecommendations >= 1 and (.data.items[0] | has("calculation"))' >/dev/null

echo "3. Fast / slow analysis"
api "$ADMIN" GET '/analytics/fast-moving?days=30' | jq -e '.data.summary.fastMovingCount >= 1' >/dev/null

echo "4. RBAC: branch manager denied for other branch"
STATUS=$(curl -s -o "$TMP/denied.json" -w '%{http_code}' -H "Authorization: Bearer $MANAGER" "$BASE/inventory?branchId=INVALID")
[ "$STATUS" = "403" ] || { cat "$TMP/denied.json"; exit 1; }

BRANCH_ID=$(api "$ADMIN" GET '/branches/options' | jq -r '.data[0].id')
PRODUCT_ID=$(api "$ADMIN" GET '/products?status=ACTIVE&pageSize=1' | jq -r '.data.items[0].id')

echo "5. Stock adjustment creates a ledger entry"
BEFORE=$(api "$ADMIN" GET "/inventory/$BRANCH_ID/$PRODUCT_ID" | jq -r '.data.quantity // 0')
ADJ=$(api "$ADMIN" POST '/inventory/adjustments' "{\"branchId\":\"$BRANCH_ID\",\"productId\":\"$PRODUCT_ID\",\"quantity\":5,\"mode\":\"DELTA\",\"notes\":\"smoke test\"}")
echo "$ADJ" | jq -e '.data.transactionNumber | startswith("SM-")' >/dev/null
AFTER=$(api "$ADMIN" GET "/inventory/$BRANCH_ID/$PRODUCT_ID" | jq -r '.data.quantity // 0')
[ "$(echo "$AFTER - $BEFORE" | bc)" = "5" ] || { echo "adjustment mismatch $BEFORE -> $AFTER"; exit 1; }

echo "6. Transfer lifecycle"
DEST=$(api "$ADMIN" GET '/branches/options' | jq -r '.data[1].id')
TRF=$(api "$ADMIN" POST '/transfers' "{\"sourceBranchId\":\"$BRANCH_ID\",\"destinationBranchId\":\"$DEST\",\"items\":[{\"productId\":\"$PRODUCT_ID\",\"requestedQuantity\":3}]}")
TRF_ID=$(echo "$TRF" | jq -r '.data.id')
[ -n "$TRF_ID" ] && [ "$TRF_ID" != "null" ] || { echo "$TRF"; exit 1; }
api "$ADMIN" POST "/transfers/$TRF_ID/submit" >/dev/null
api "$ADMIN" POST "/transfers/$TRF_ID/approve" >/dev/null
api "$ADMIN" POST "/transfers/$TRF_ID/dispatch" | jq -e '.data.status == "IN_TRANSIT"' >/dev/null
ITEM_ID=$(api "$ADMIN" GET "/transfers/$TRF_ID" | jq -r '.data.items[0].id')
api "$ADMIN" POST "/transfers/$TRF_ID/receive" "{\"items\":[{\"itemId\":\"$ITEM_ID\",\"quantity\":1}]}" | jq -e '.data.status == "PARTIALLY_RECEIVED"' >/dev/null
api "$ADMIN" POST "/transfers/$TRF_ID/receive" "{\"items\":[{\"itemId\":\"$ITEM_ID\",\"quantity\":2}]}" | jq -e '.data.status == "COMPLETED"' >/dev/null

echo "7. Purchase order receiving updates stock"
SUPPLIER=$(api "$ADMIN" GET '/suppliers/options' | jq -r '.data[0].id')
PO=$(api "$ADMIN" POST '/purchase-orders' "{\"supplierId\":\"$SUPPLIER\",\"destinationBranchId\":\"$BRANCH_ID\",\"items\":[{\"productId\":\"$PRODUCT_ID\",\"quantity\":10,\"unitPrice\":12000}]}")
PO_ID=$(echo "$PO" | jq -r '.data.id')
api "$ADMIN" POST "/purchase-orders/$PO_ID/submit" >/dev/null
PO_ITEM=$(api "$ADMIN" GET "/purchase-orders/$PO_ID" | jq -r '.data.items[0].id')
api "$ADMIN" POST "/purchase-orders/$PO_ID/receive" "{\"items\":[{\"itemId\":\"$PO_ITEM\",\"quantity\":4}]}" | jq -e '.data.status == "PARTIALLY_RECEIVED"' >/dev/null
api "$ADMIN" POST "/purchase-orders/$PO_ID/receive" "{\"items\":[{\"itemId\":\"$PO_ITEM\",\"quantity\":6}]}" | jq -e '.data.status == "RECEIVED"' >/dev/null

echo "8. Export CSV"
curl -s -H "Authorization: Bearer $ADMIN" "$BASE/exports/products?format=csv" | head -1 | grep -q 'SKU'

echo "✅ Semua alur utama API berhasil"
