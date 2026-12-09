package splitbro.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Provides 100+ world currencies, symbols, FX rates (relative to 1 USD),
 * and precise BigDecimal currency conversion.
 */
public final class CurrencyService {
    public static final class CurrencyInfo {
        public final String code;
        public final String symbol;
        public final String name;
        public final double rateFromUsd;

        public CurrencyInfo(String code, String symbol, String name, double rateFromUsd) {
            this.code = code;
            this.symbol = symbol;
            this.name = name;
            this.rateFromUsd = rateFromUsd;
        }

        public Map<String, Object> toMap(double effectiveRate) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", code);
            m.put("symbol", symbol);
            m.put("name", name);
            m.put("rateFromUsd", effectiveRate);
            return m;
        }
    }

    private static final Map<String, CurrencyInfo> CURRENCIES = new LinkedHashMap<>();
    private static final Map<String, Double> LIVE_RATES = new ConcurrentHashMap<>();

    static {
        add("USD", "$", "US Dollar", 1.00);
        add("EUR", "€", "Euro", 0.92);
        add("GBP", "£", "British Pound", 0.79);
        add("INR", "₹", "Indian Rupee", 84.15);
        add("CAD", "CA$", "Canadian Dollar", 1.39);
        add("AUD", "A$", "Australian Dollar", 1.52);
        add("JPY", "¥", "Japanese Yen", 153.40);
        add("CNY", "¥", "Chinese Yuan", 7.18);
        add("CHF", "CHF", "Swiss Franc", 0.88);
        add("SGD", "S$", "Singapore Dollar", 1.33);
        add("AED", "د.إ", "UAE Dirham", 3.67);
        add("SAR", "﷼", "Saudi Riyal", 3.75);
        add("MXN", "MX$", "Mexican Peso", 20.10);
        add("BRL", "R$", "Brazilian Real", 5.78);
        add("KRW", "₩", "South Korean Won", 1395.0);
        add("HKD", "HK$", "Hong Kong Dollar", 7.77);
        add("NZD", "NZ$", "New Zealand Dollar", 1.67);
        add("SEK", "kr", "Swedish Krona", 10.75);
        add("NOK", "kr", "Norwegian Krone", 10.95);
        add("DKK", "kr", "Danish Krone", 6.87);
        add("PLN", "zł", "Polish Zloty", 4.02);
        add("CZK", "Kč", "Czech Koruna", 23.35);
        add("HUF", "Ft", "Hungarian Forint", 376.0);
        add("RON", "lei", "Romanian Leu", 4.58);
        add("BGN", "лв", "Bulgarian Lev", 1.80);
        add("TRY", "₺", "Turkish Lira", 34.45);
        add("ZAR", "R", "South African Rand", 17.90);
        add("THB", "฿", "Thai Baht", 34.10);
        add("IDR", "Rp", "Indonesian Rupiah", 15850.0);
        add("MYR", "RM", "Malaysian Ringgit", 4.42);
        add("PHP", "₱", "Philippine Peso", 58.60);
        add("VND", "₫", "Vietnamese Dong", 25350.0);
        add("TWD", "NT$", "New Taiwan Dollar", 32.30);
        add("ILS", "₪", "Israeli New Shekel", 3.74);
        add("EGP", "E£", "Egyptian Pound", 49.20);
        add("NGN", "₦", "Nigerian Naira", 1665.0);
        add("KES", "KSh", "Kenyan Shilling", 129.0);
        add("GHS", "₵", "Ghanaian Cedi", 16.10);
        add("MAD", "MAD", "Moroccan Dirham", 9.95);
        add("ARS", "ARS$", "Argentine Peso", 998.0);
        add("CLP", "CLP$", "Chilean Peso", 965.0);
        add("COP", "COL$", "Colombian Peso", 4410.0);
        add("PEN", "S/", "Peruvian Sol", 3.78);
        add("UYU", "$U", "Uruguayan Peso", 42.10);
        add("CRC", "₡", "Costa Rican Colon", 511.0);
        add("DOP", "RD$", "Dominican Peso", 60.20);
        add("GTQ", "Q", "Guatemalan Quetzal", 7.72);
        add("HNL", "L", "Honduran Lempira", 25.10);
        add("NIO", "C$", "Nicaraguan Cordoba", 36.80);
        add("PAB", "B/.", "Panamanian Balboa", 1.00);
        add("PYG", "₲", "Paraguayan Guarani", 7810.0);
        add("BOB", "Bs.", "Bolivian Boliviano", 6.91);
        add("JMD", "J$", "Jamaican Dollar", 158.0);
        add("TTD", "TT$", "Trinidad & Tobago Dollar", 6.78);
        add("BBD", "Bds$", "Barbadian Dollar", 2.00);
        add("BSD", "B$", "Bahamian Dollar", 1.00);
        add("ISK", "kr", "Icelandic Krona", 137.5);
        add("RUB", "₽", "Russian Ruble", 98.0);
        add("UAH", "₴", "Ukrainian Hryvnia", 41.30);
        add("GEL", "₾", "Georgian Lari", 2.73);
        add("AMD", "֏", "Armenian Dram", 387.0);
        add("AZN", "₼", "Azerbaijani Manat", 1.70);
        add("KZT", "₸", "Kazakhstani Tenge", 493.0);
        add("UZS", "so'm", "Uzbekistani Som", 12800.0);
        add("PKR", "₨", "Pakistani Rupee", 277.8);
        add("BDT", "৳", "Bangladeshi Taka", 119.5);
        add("LKR", "Rs", "Sri Lankan Rupee", 293.0);
        add("NPR", "रू", "Nepalese Rupee", 134.6);
        add("MMK", "K", "Myanmar Kyat", 2100.0);
        add("KHR", "៛", "Cambodian Riel", 4065.0);
        add("LAK", "₭", "Lao Kip", 21900.0);
        add("MNT", "₮", "Mongolian Tugrik", 3400.0);
        add("KWD", "KD", "Kuwaiti Dinar", 0.307);
        add("QAR", "QR", "Qatari Riyal", 3.64);
        add("OMR", "OMR", "Omani Rial", 0.385);
        add("BHD", "BD", "Bahraini Dinar", 0.376);
        add("JOD", "JD", "Jordanian Dinar", 0.709);
        add("LBP", "L£", "Lebanese Pound", 89500.0);
        add("IQD", "IQD", "Iraqi Dinar", 1310.0);
        add("IRR", "﷼", "Iranian Rial", 42000.0);
        add("TND", "DT", "Tunisian Dinar", 3.12);
        add("DZD", "DA", "Algerian Dinar", 133.5);
        add("ETB", "Br", "Ethiopian Birr", 121.0);
        add("TZS", "TSh", "Tanzanian Shilling", 2680.0);
        add("UGX", "USh", "Ugandan Shilling", 3670.0);
        add("RWF", "FRw", "Rwandan Franc", 1365.0);
        add("ZMW", "ZK", "Zambian Kwacha", 26.8);
        add("BWP", "P", "Botswana Pula", 13.4);
        add("MUR", "₨", "Mauritian Rupee", 46.2);
        add("NAD", "N$", "Namibian Dollar", 17.9);
        add("XOF", "CFA", "West African CFA Franc", 603.0);
        add("XAF", "FCFA", "Central African CFA Franc", 603.0);
        add("XPF", "₣", "CFP Franc", 109.7);
        add("FJD", "FJ$", "Fijian Dollar", 2.25);
        add("PGK", "K", "Papua New Guinean Kina", 3.96);
        add("ALL", "L", "Albanian Lek", 91.5);
        add("RSD", "дин", "Serbian Dinar", 107.8);
        add("MKD", "ден", "Macedonian Denar", 56.6);
        add("BAM", "KM", "Bosnia Convertible Mark", 1.80);
        add("MDL", "L", "Moldovan Leu", 18.0);
        add("BYN", "Br", "Belarusian Ruble", 3.28);
        add("BND", "B$", "Brunei Dollar", 1.33);
        add("MOP", "MOP$", "Macanese Pataca", 8.00);
        add("MVR", "Rf", "Maldivian Rufiyaa", 15.4);
        add("BTN", "Nu.", "Bhutanese Ngultrum", 84.15);
    }

    private static void add(String code, String symbol, String name, double rate) {
        CURRENCIES.put(code, new CurrencyInfo(code, symbol, name, rate));
        LIVE_RATES.put(code, rate);
    }

    public static List<Map<String, Object>> listAll() {
        List<Map<String, Object>> list = new ArrayList<>(CURRENCIES.size());
        for (CurrencyInfo info : CURRENCIES.values()) {
            list.add(info.toMap(getRateFromUsd(info.code)));
        }
        return list;
    }

    public static boolean isSupported(String code) {
        return code != null && CURRENCIES.containsKey(code.toUpperCase(Locale.ROOT));
    }

    public static double getRateFromUsd(String code) {
        if (code == null) return 1.0;
        String upper = code.toUpperCase(Locale.ROOT);
        Double r = LIVE_RATES.get(upper);
        return r != null ? r : 1.0;
    }

    public static void updateRate(String code, double rateFromUsd) {
        if (code == null || rateFromUsd <= 0) return;
        String upper = code.toUpperCase(Locale.ROOT);
        if (CURRENCIES.containsKey(upper)) {
            LIVE_RATES.put(upper, rateFromUsd);
        }
    }

    public static double convert(double amount, String fromCode, String toCode) {
        String from = (fromCode == null || fromCode.isBlank()) ? "USD" : fromCode.toUpperCase(Locale.ROOT);
        String to = (toCode == null || toCode.isBlank()) ? "USD" : toCode.toUpperCase(Locale.ROOT);
        if (from.equals(to)) {
            return round2(amount);
        }
        double fromRate = getRateFromUsd(from);
        double toRate = getRateFromUsd(to);
        BigDecimal bdAmount = BigDecimal.valueOf(amount);
        BigDecimal bdFrom = BigDecimal.valueOf(fromRate);
        BigDecimal bdTo = BigDecimal.valueOf(toRate);
        BigDecimal usd = bdAmount.divide(bdFrom, 8, RoundingMode.HALF_UP);
        return usd.multiply(bdTo).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    public static double round2(double v) {
        return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
