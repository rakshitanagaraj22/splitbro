package splitbro.server;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import splitbro.model.Models.*;
import splitbro.service.CurrencyService;
import splitbro.service.ReceiptParserService;
import splitbro.store.DataStore;
import splitbro.util.Json;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;

/**
 * Pure Java REST API controller handling Splitwise core + Pro endpoints.
 */
public final class ApiHandler implements HttpHandler {
    private final DataStore store;

    public ApiHandler(DataStore store) {
        this.store = store;
    }

    @Override
    public void handle(HttpExchange ex) throws IOException {
        String method = ex.getRequestMethod().toUpperCase(Locale.ROOT);
        String path = ex.getRequestURI().getPath();
        if (method.equals("OPTIONS")) {
            sendJson(ex, 204, "");
            return;
        }
        try {
            String token = ex.getRequestHeaders().getFirst("X-Auth-Token");
            User currentUser = store.authenticate(token);
            Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());

            if (path.equals("/api/health") && method.equals("GET")) {
                sendJson(ex, 200, Json.stringify(Map.of("ok", true, "pro", true, "engine", "Java 21")));
                return;
            }
            if (path.equals("/api/bootstrap") && method.equals("GET")) {
                sendJson(ex, 200, Json.stringify(store.buildBootstrap(currentUser)));
                return;
            }
            if (path.equals("/api/auth/login") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                sendJson(ex, 200, Json.stringify(store.login(Json.str(body, "email", ""), Json.str(body, "password", ""))));
                return;
            }
            if (path.equals("/api/auth/signup") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                sendJson(ex, 200, Json.stringify(store.signup(
                        Json.str(body, "name", ""),
                        Json.str(body, "email", ""),
                        Json.str(body, "password", ""),
                        Json.str(body, "defaultCurrency", "USD")
                )));
                return;
            }
            if (path.equals("/api/auth/switch") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                sendJson(ex, 200, Json.stringify(store.switchDemoUser(Json.str(body, "userId", ""))));
                return;
            }
            if (path.equals("/api/settings") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                User updated = store.updateSettings(currentUser.id, body);
                sendJson(ex, 200, Json.stringify(Map.of("user", updated.toMap(false))));
                return;
            }
            if (path.equals("/api/friends") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                User friend = store.addFriend(currentUser.id, Json.str(body, "name", ""), Json.str(body, "email", ""));
                sendJson(ex, 200, Json.stringify(Map.of("friend", friend.toMap(false))));
                return;
            }
            if (path.startsWith("/api/friends/") && method.equals("DELETE")) {
                String fid = path.substring("/api/friends/".length());
                store.removeFriend(currentUser.id, fid);
                sendJson(ex, 200, Json.stringify(Map.of("ok", true)));
                return;
            }
            if (path.equals("/api/groups") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                Group g = store.saveGroup(currentUser.id, body, null);
                sendJson(ex, 200, Json.stringify(Map.of("group", g.toMap())));
                return;
            }
            if (path.startsWith("/api/groups/") && path.endsWith("/delete") && method.equals("POST")) {
                String gid = path.substring("/api/groups/".length(), path.length() - "/delete".length());
                Group g = store.toggleGroupDeleted(currentUser.id, gid, true);
                sendJson(ex, 200, Json.stringify(Map.of("group", g.toMap())));
                return;
            }
            if (path.startsWith("/api/groups/") && path.endsWith("/restore") && method.equals("POST")) {
                String gid = path.substring("/api/groups/".length(), path.length() - "/restore".length());
                Group g = store.toggleGroupDeleted(currentUser.id, gid, false);
                sendJson(ex, 200, Json.stringify(Map.of("group", g.toMap())));
                return;
            }
            if (path.startsWith("/api/groups/") && method.equals("PUT")) {
                String gid = path.substring("/api/groups/".length());
                Map<String, Object> body = readJsonBody(ex);
                Group g = store.saveGroup(currentUser.id, body, gid);
                sendJson(ex, 200, Json.stringify(Map.of("group", g.toMap())));
                return;
            }
            if (path.equals("/api/expenses") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                Expense e = store.saveExpense(currentUser.id, body, null);
                sendJson(ex, 200, Json.stringify(Map.of("expense", e.toMap())));
                return;
            }
            if (path.equals("/api/expenses/recurring/run") && method.equals("POST")) {
                int created = store.runDueRecurringExpenses(currentUser.id);
                sendJson(ex, 200, Json.stringify(Map.of("createdCount", created)));
                return;
            }
            if (path.startsWith("/api/expenses/")) {
                String rest = path.substring("/api/expenses/".length());
                if (rest.endsWith("/delete") && method.equals("POST")) {
                    String eid = rest.substring(0, rest.length() - "/delete".length());
                    sendJson(ex, 200, Json.stringify(Map.of("expense", store.setExpenseDeleted(currentUser.id, eid, true).toMap())));
                    return;
                }
                if (rest.endsWith("/restore") && method.equals("POST")) {
                    String eid = rest.substring(0, rest.length() - "/restore".length());
                    sendJson(ex, 200, Json.stringify(Map.of("expense", store.setExpenseDeleted(currentUser.id, eid, false).toMap())));
                    return;
                }
                if (rest.endsWith("/convert") && method.equals("POST")) {
                    String eid = rest.substring(0, rest.length() - "/convert".length());
                    Map<String, Object> body = readJsonBody(ex);
                    String to = Json.str(body, "targetCurrency", currentUser.defaultCurrency);
                    sendJson(ex, 200, Json.stringify(Map.of("expense", store.convertExpenseCurrency(currentUser.id, eid, to).toMap())));
                    return;
                }
                if (rest.endsWith("/comments") && method.equals("POST")) {
                    String eid = rest.substring(0, rest.length() - "/comments".length());
                    Map<String, Object> body = readJsonBody(ex);
                    Comment c = store.addComment(currentUser.id, eid, Json.str(body, "content", ""));
                    sendJson(ex, 200, Json.stringify(Map.of("comment", c.toMap())));
                    return;
                }
                if (rest.contains("/comments/") && method.equals("DELETE")) {
                    String[] parts = rest.split("/comments/", 2);
                    store.deleteComment(currentUser.id, parts[0], parts[1]);
                    sendJson(ex, 200, Json.stringify(Map.of("ok", true)));
                    return;
                }
                if (!rest.contains("/") && method.equals("PUT")) {
                    Map<String, Object> body = readJsonBody(ex);
                    Expense e = store.saveExpense(currentUser.id, body, rest);
                    sendJson(ex, 200, Json.stringify(Map.of("expense", e.toMap())));
                    return;
                }
            }
            if (path.equals("/api/settle") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                String payerId = Json.str(body, "fromUserId", currentUser.id);
                String payeeId = Json.str(body, "toUserId", "");
                double amount = Json.dbl(body, "amount", 0.0);
                String currency = Json.str(body, "currencyCode", currentUser.defaultCurrency);
                String methodLabel = Json.str(body, "paymentMethod", "cash");
                String groupId = Json.str(body, "groupId", "");
                if (payeeId.isBlank() || amount <= 0) {
                    throw new IllegalArgumentException("Valid recipient and positive settlement amount are required");
                }
                Map<String, Object> expReq = new LinkedHashMap<>();
                expReq.put("groupId", groupId);
                expReq.put("description", "Settle up (" + methodLabel.toUpperCase(Locale.ROOT) + ")");
                expReq.put("cost", amount);
                expReq.put("currencyCode", currency);
                expReq.put("category", "payment");
                expReq.put("date", Json.str(body, "date", LocalDate.now().toString()));
                expReq.put("splitType", "exact");
                expReq.put("isPayment", true);
                expReq.put("paymentMethod", methodLabel);
                expReq.put("paymentReference", Json.str(body, "paymentReference", "TXN-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase()));
                expReq.put("notes", Json.str(body, "notes", ""));
                expReq.put("shares", List.of(
                        Map.of("userId", payerId, "paidShare", amount, "inputWeight", 0.0),
                        Map.of("userId", payeeId, "paidShare", 0.0, "inputWeight", amount)
                ));
                Expense e = store.saveExpense(currentUser.id, expReq, null);
                sendJson(ex, 200, Json.stringify(Map.of("expense", e.toMap())));
                return;
            }
            if (path.equals("/api/receipts/scan") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                String text = Json.str(body, "receiptText", "");
                String cur = Json.str(body, "currencyCode", currentUser.defaultCurrency);
                sendJson(ex, 200, Json.stringify(ReceiptParserService.parseReceiptText(text, cur)));
                return;
            }
            if (path.equals("/api/defaults") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                DefaultSplit ds = store.saveDefaultSplit(currentUser.id, body);
                sendJson(ex, 200, Json.stringify(Map.of("defaultSplit", ds.toMap())));
                return;
            }
            if (path.startsWith("/api/defaults/") && method.equals("DELETE")) {
                String id = path.substring("/api/defaults/".length());
                store.deleteDefaultSplit(id);
                sendJson(ex, 200, Json.stringify(Map.of("ok", true)));
                return;
            }
            if (path.equals("/api/search") && method.equals("GET")) {
                String cur = query.getOrDefault("targetCurrency", currentUser.defaultCurrency);
                sendJson(ex, 200, Json.stringify(Map.of("expenses", store.searchExpenses(query, cur))));
                return;
            }
            if (path.equals("/api/analytics") && method.equals("GET")) {
                String cur = query.getOrDefault("currency", currentUser.defaultCurrency);
                String gid = query.getOrDefault("groupId", "");
                sendJson(ex, 200, Json.stringify(store.computeAnalytics(currentUser.id, gid, cur)));
                return;
            }
            if (path.equals("/api/currencies") && method.equals("GET")) {
                sendJson(ex, 200, Json.stringify(Map.of("currencies", CurrencyService.listAll())));
                return;
            }
            if (path.equals("/api/currencies/rate") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                String code = Json.str(body, "code", "");
                double rate = Json.dbl(body, "rateFromUsd", 0.0);
                if (!CurrencyService.isSupported(code) || rate <= 0) {
                    throw new IllegalArgumentException("Valid currency code and positive rateFromUsd required");
                }
                CurrencyService.updateRate(code, rate);
                sendJson(ex, 200, Json.stringify(Map.of("ok", true, "code", code, "rateFromUsd", rate)));
                return;
            }
            if (path.equals("/api/export.csv") && method.equals("GET")) {
                String csv = store.exportCsv(query.getOrDefault("groupId", ""));
                byte[] bytes = csv.getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().set("Content-Type", "text/csv; charset=utf-8");
                ex.getResponseHeaders().set("Content-Disposition", "attachment; filename=\"splitbro-expenses.csv\"");
                ex.sendResponseHeaders(200, bytes.length);
                try (OutputStream os = ex.getResponseBody()) { os.write(bytes); }
                return;
            }
            if (path.equals("/api/sync") && method.equals("POST")) {
                Map<String, Object> body = readJsonBody(ex);
                int applied = 0;
                for (Object opObj : Json.asList(body.get("operations"))) {
                    Map<String, Object> op = Json.asMap(opObj);
                    String kind = Json.str(op, "kind", "");
                    Map<String, Object> payload = Json.asMap(op.get("payload"));
                    if (kind.equals("create_expense")) {
                        store.saveExpense(currentUser.id, payload, null);
                        applied++;
                    } else if (kind.equals("add_comment")) {
                        store.addComment(currentUser.id, Json.str(payload, "expenseId", ""), Json.str(payload, "content", ""));
                        applied++;
                    }
                }
                sendJson(ex, 200, Json.stringify(Map.of("applied", applied, "bootstrap", store.buildBootstrap(currentUser))));
                return;
            }

            sendJson(ex, 404, Json.stringify(Map.of("error", "Not found: " + method + " " + path)));
        } catch (IllegalArgumentException badReq) {
            sendJson(ex, 400, Json.stringify(Map.of("error", badReq.getMessage())));
        } catch (Exception err) {
            err.printStackTrace();
            sendJson(ex, 500, Json.stringify(Map.of("error", "Server error: " + err.getMessage())));
        }
    }

    private static Map<String, Object> readJsonBody(HttpExchange ex) throws IOException {
        try (InputStream is = ex.getRequestBody()) {
            String raw = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            if (raw.isBlank()) return Collections.emptyMap();
            return Json.parseObject(raw);
        }
    }

    private static Map<String, String> parseQuery(String raw) {
        Map<String, String> map = new LinkedHashMap<>();
        if (raw == null || raw.isBlank()) return map;
        for (String pair : raw.split("&")) {
            int idx = pair.indexOf('=');
            if (idx >= 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                String v = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                map.put(k, v);
            }
        }
        return map;
    }

    private static void sendJson(HttpExchange ex, int status, String json) throws IOException {
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        if (status == 204) {
            ex.sendResponseHeaders(204, -1);
            return;
        }
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
    }
}
