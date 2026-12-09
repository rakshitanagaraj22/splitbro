package splitbro.service;

import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Smart Receipt Scanner & Line-Item Parser for Splitwise Pro Receipt Scanning + Itemization.
 * Extracts merchant, date, currency, line items, tax, tip, and total from raw OCR/receipt text
 * or structured receipt presets.
 */
public final class ReceiptParserService {
    private ReceiptParserService() {}

    private static final Pattern PRICE_AT_END = Pattern.compile(
            "^(?:(\\d+)\\s*[xX]\\s+)?(.+?)\\s+(?:([$€£₹¥])\\s*)?(\\d+(?:[.,]\\d{1,2})?)\\s*$"
    );
    private static final Pattern DATE_PATTERN = Pattern.compile(
            "\\b(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})\\b"
    );

    public static Map<String, Object> parseReceiptText(String rawText, String fallbackCurrency) {
        Map<String, Object> out = new LinkedHashMap<>();
        String currency = fallbackCurrency != null && !fallbackCurrency.isBlank() ? fallbackCurrency : "USD";
        if (rawText == null || rawText.isBlank()) {
            out.put("merchant", "Scanned Receipt");
            out.put("date", LocalDate.now().toString());
            out.put("currencyCode", currency);
            out.put("items", Collections.emptyList());
            out.put("tax", 0.0);
            out.put("tip", 0.0);
            out.put("total", 0.0);
            return out;
        }

        if (rawText.contains("€")) currency = "EUR";
        else if (rawText.contains("£")) currency = "GBP";
        else if (rawText.contains("₹")) currency = "INR";
        else if (rawText.contains("¥")) currency = "JPY";

        String merchant = "Scanned Receipt";
        String detectedDate = LocalDate.now().toString();
        double tax = 0.0;
        double tip = 0.0;
        double declaredTotal = 0.0;
        List<Map<String, Object>> items = new ArrayList<>();

        String[] lines = rawText.split("\\r?\\n");
        boolean merchantSet = false;
        int itemSeq = 1;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty()) continue;

            Matcher dm = DATE_PATTERN.matcher(line);
            if (dm.find()) {
                detectedDate = normalizeDate(dm.group(1));
            }

            if (!merchantSet && !line.matches(".*\\d+[.,]\\d{2}.*") && line.length() >= 3) {
                merchant = line.replaceAll("[^a-zA-Z0-9 &'.-]", "").trim();
                if (!merchant.isEmpty()) merchantSet = true;
                continue;
            }

            Matcher pm = PRICE_AT_END.matcher(line);
            if (pm.matches()) {
                int qty = pm.group(1) != null ? Integer.parseInt(pm.group(1)) : 1;
                String label = pm.group(2).trim();
                double amount = Double.parseDouble(pm.group(4).replace(',', '.'));
                String lower = label.toLowerCase(Locale.ROOT);

                if (lower.contains("subtotal") || lower.contains("sub total") || lower.contains("sub-total")) {
                    continue;
                } else if (lower.contains("tax") || lower.contains("gst") || lower.contains("vat") || lower.contains("hst")) {
                    tax += amount;
                } else if (lower.contains("tip") || lower.contains("gratuity") || lower.contains("service charge")) {
                    tip += amount;
                } else if (lower.equals("total") || lower.contains("grand total") || lower.contains("amount due") || lower.contains("balance due")) {
                    declaredTotal = amount;
                } else {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", "scan_" + (itemSeq++));
                    item.put("name", label);
                    item.put("quantity", qty);
                    item.put("price", qty > 1 ? SplitCalculator.round2(amount / qty) : amount);
                    items.add(item);
                }
            }
        }

        double itemsSum = 0;
        for (Map<String, Object> it : items) {
            double p = ((Number) it.get("price")).doubleValue();
            int q = ((Number) it.get("quantity")).intValue();
            itemsSum += p * q;
        }
        double computedTotal = SplitCalculator.round2(itemsSum + tax + tip);
        double finalTotal = declaredTotal > 0 ? declaredTotal : computedTotal;

        out.put("merchant", merchant.isEmpty() ? "Scanned Receipt" : merchant);
        out.put("date", detectedDate);
        out.put("currencyCode", currency);
        out.put("items", items);
        out.put("tax", SplitCalculator.round2(tax));
        out.put("tip", SplitCalculator.round2(tip));
        out.put("subtotal", SplitCalculator.round2(itemsSum));
        out.put("total", SplitCalculator.round2(finalTotal));
        return out;
    }

    private static String normalizeDate(String raw) {
        try {
            if (raw.matches("\\d{4}-\\d{2}-\\d{2}")) return raw;
            String[] p = raw.split("[/-]");
            if (p.length == 3) {
                int m = Integer.parseInt(p[0]);
                int d = Integer.parseInt(p[1]);
                int y = Integer.parseInt(p[2]);
                if (y < 100) y += 2000;
                if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                    return LocalDate.of(y, m, d).toString();
                }
            }
        } catch (Exception ignored) {}
        return LocalDate.now().toString();
    }
}
