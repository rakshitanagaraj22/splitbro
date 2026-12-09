package splitbro;

import splitbro.model.Models.*;
import splitbro.service.CurrencyService;
import splitbro.service.ReceiptParserService;
import splitbro.service.SplitCalculator;
import splitbro.store.DataStore;
import splitbro.util.Json;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;

/**
 * Pure Java automated verification suite for SplitBro core & Pro features.
 */
public final class SplitBroTests {
    public static void main(String[] args) throws Exception {
        testJsonRoundTrip();
        testStandardSplitsAndRounding();
        testItemizedProportionalTaxTip();
        testCurrencyConversion();
        testDebtSimplification();
        testReceiptScanner();
        testDataStoreEndToEnd();
        System.out.println("ALL SPLITBRO JAVA TESTS PASSED!");
    }

    private static void assertTrue(boolean cond, String msg) {
        if (!cond) throw new AssertionError("Assertion failed: " + msg);
    }

    private static void assertClose(double actual, double expected, String msg) {
        if (Math.abs(actual - expected) > 0.015) {
            throw new AssertionError(msg + " — expected " + expected + " but got " + actual);
        }
    }

    private static void testJsonRoundTrip() {
        Map<String, Object> src = new LinkedHashMap<>();
        src.put("name", "Izakaya \"Neon\"\nLine2");
        src.put("cost", 109.22);
        src.put("ok", true);
        src.put("tags", List.of("food", "pro"));
        String json = Json.stringify(src);
        Map<String, Object> parsed = Json.parseObject(json);
        assertTrue(Json.str(parsed, "name", "").equals("Izakaya \"Neon\"\nLine2"), "JSON escape round-trip");
        assertClose(Json.dbl(parsed, "cost", 0), 109.22, "JSON number round-trip");
        assertTrue(Json.bool(parsed, "ok", false), "JSON boolean round-trip");
    }

    private static void testStandardSplitsAndRounding() {
        List<SplitCalculator.SplitInput> eq = List.of(
                si("a", 100.0, 0), si("b", 0, 0), si("c", 0, 0)
        );
        List<ExpenseShare> eqOut = SplitCalculator.computeStandardSplits(100.0, "equal", eq);
        double sum = eqOut.stream().mapToDouble(s -> s.owedShare).sum();
        assertClose(sum, 100.0, "Equal split penny rounding sum");

        List<SplitCalculator.SplitInput> pct = List.of(
                si("a", 200.0, 60), si("b", 0, 40)
        );
        List<ExpenseShare> pctOut = SplitCalculator.computeStandardSplits(200.0, "percent", pct);
        assertClose(pctOut.get(0).owedShare, 120.0, "Percent 60%");
        assertClose(pctOut.get(1).owedShare, 80.0, "Percent 40%");

        List<SplitCalculator.SplitInput> sh = List.of(
                si("a", 90.0, 2), si("b", 0, 1)
        );
        List<ExpenseShare> shOut = SplitCalculator.computeStandardSplits(90.0, "shares", sh);
        assertClose(shOut.get(0).owedShare, 60.0, "Shares 2x");
        assertClose(shOut.get(1).owedShare, 30.0, "Shares 1x");

        List<SplitCalculator.SplitInput> adj = List.of(
                si("a", 100.0, 0), si("b", 0, 20)
        );
        List<ExpenseShare> adjOut = SplitCalculator.computeStandardSplits(100.0, "adjustment", adj);
        assertClose(adjOut.get(0).owedShare, 40.0, "Adjustment base");
        assertClose(adjOut.get(1).owedShare, 60.0, "Adjustment base + 20");
    }

    private static void testItemizedProportionalTaxTip() {
        ExpenseItem i1 = new ExpenseItem();
        i1.name = "Steak"; i1.price = 60.0; i1.quantity = 1; i1.assignedUserIds.add("a");
        ExpenseItem i2 = new ExpenseItem();
        i2.name = "Salad"; i2.price = 20.0; i2.quantity = 1; i2.assignedUserIds.add("b");
        ExpenseItem i3 = new ExpenseItem();
        i3.name = "Shared Dessert"; i3.price = 20.0; i3.quantity = 1; i3.assignedUserIds.addAll(List.of("a", "b"));

        // Subtotals: a = 70 (70%), b = 30 (30%). Tax + Tip = 20.00 -> a gets 14, b gets 6
        List<ExpenseShare> shares = SplitCalculator.computeItemizedSplits(
                List.of(i1, i2, i3), 10.0, 10.0, Map.of("a", 120.0), List.of("a", "b")
        );
        assertClose(shares.get(0).owedShare, 84.0, "Itemized user A proportional tax+tip");
        assertClose(shares.get(1).owedShare, 36.0, "Itemized user B proportional tax+tip");
    }

    private static void testCurrencyConversion() {
        assertTrue(CurrencyService.listAll().size() >= 100, "100+ currencies supported");
        double eur = CurrencyService.convert(100.0, "USD", "EUR");
        assertTrue(eur > 50 && eur < 150, "USD->EUR reasonable conversion");
        assertClose(CurrencyService.convert(500.0, "INR", "INR"), 500.0, "Same currency identity");
    }

    private static void testDebtSimplification() {
        // A pays 10 for A & B (B owes A 5). B pays 10 for B & C (C owes B 5).
        // Simplified should collapse to C owes A 5 (1 transfer instead of 2).
        Expense e1 = new Expense();
        e1.id = "1"; e1.currencyCode = "USD"; e1.date = "2026-12-01";
        e1.shares = SplitCalculator.computeStandardSplits(10.0, "equal", List.of(si("A", 10.0, 0), si("B", 0, 0)));

        Expense e2 = new Expense();
        e2.id = "2"; e2.currencyCode = "USD"; e2.date = "2026-12-01";
        e2.shares = SplitCalculator.computeStandardSplits(10.0, "equal", List.of(si("B", 10.0, 0), si("C", 0, 0)));

        List<DebtEdge> simplified = SplitCalculator.simplifyDebts(List.of(e1, e2), null, "USD");
        assertTrue(simplified.size() == 1, "Chain A<-B<-C simplified to 1 transfer");
        assertTrue(simplified.get(0).fromUserId.equals("C") && simplified.get(0).toUserId.equals("A"), "C pays A directly");
        assertClose(simplified.get(0).amount, 5.0, "Simplified amount");
    }

    private static void testReceiptScanner() {
        String sample = "OSTERIA MOZZA\n2026-12-01\n2x Truffle Pasta 44.00\nTiramisu 14.00\nTax 5.80\nTip 10.00\nTotal 73.80";
        Map<String, Object> parsed = ReceiptParserService.parseReceiptText(sample, "USD");
        assertTrue(Json.str(parsed, "merchant", "").contains("OSTERIA"), "Merchant extracted");
        assertTrue(Json.asList(parsed.get("items")).size() == 2, "2 line items extracted");
        assertClose(Json.dbl(parsed, "tax", 0), 5.80, "Tax extracted");
        assertClose(Json.dbl(parsed, "tip", 0), 10.00, "Tip extracted");
        assertClose(Json.dbl(parsed, "total", 0), 73.80, "Total extracted");
    }

    private static void testDataStoreEndToEnd() throws Exception {
        Path tmp = Files.createTempFile("splitbro-test-", ".json");
        Files.deleteIfExists(tmp);
        try {
            DataStore store = new DataStore(tmp);
            User alex = store.authenticate(null);
            assertTrue(alex.id.equals("u_alex"), "Default demo user is Alex");

            // Unlimited expenses test: create 10 expenses in a row with no daily cap
            for (int i = 0; i < 10; i++) {
                Map<String, Object> req = new LinkedHashMap<>();
                req.put("groupId", "g_demo");
                req.put("description", "Unlimited Coffee #" + i);
                req.put("cost", 15.0);
                req.put("currencyCode", "USD");
                req.put("category", "food");
                req.put("date", LocalDate.now().toString());
                req.put("splitType", "equal");
                req.put("shares", List.of(
                        Map.of("userId", "u_alex", "paidShare", 15.0, "inputWeight", 0),
                        Map.of("userId", "u_maya", "paidShare", 0.0, "inputWeight", 0)
                ));
                store.saveExpense(alex.id, req, null);
            }

            List<Map<String, Object>> found = store.searchExpenses(Map.of("q", "Unlimited Coffee"), "USD");
            assertTrue(found.size() == 10, "Expense search found all 10 unlimited expenses");

            Map<String, Object> analytics = store.computeAnalytics(alex.id, "g_demo", "USD");
            assertTrue(((Number) analytics.get("expenseCount")).intValue() >= 10, "Analytics aggregated expenses");

            String csv = store.exportCsv("");
            assertTrue(csv.contains("Unlimited Coffee #9"), "CSV export includes new expenses");
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private static SplitCalculator.SplitInput si(String uid, double paid, double weight) {
        SplitCalculator.SplitInput s = new SplitCalculator.SplitInput();
        s.userId = uid;
        s.paid = paid;
        s.weight = weight;
        return s;
    }
}
