package splitbro.service;

import splitbro.model.Models.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

/**
 * Pure Java financial math engine for Splitwise splits, proportional itemization,
 * multi-currency net balances, min-cash-flow debt simplification, and recurring schedules.
 */
public final class SplitCalculator {
    private SplitCalculator() {}

    public static final class SplitInput {
        public String userId;
        public double paid;
        public double weight; // exact amount, percent, share count, or +/- adjustment
    }

    /**
     * Computes exact paidShare and owedShare per user for all 5 Splitwise split modes.
     */
    public static List<ExpenseShare> computeStandardSplits(
            double totalCost,
            String splitType,
            List<SplitInput> participants
    ) {
        if (participants == null || participants.isEmpty()) {
            throw new IllegalArgumentException("At least one participant is required");
        }
        long totalCents = toCents(totalCost);
        if (totalCents < 0) {
            throw new IllegalArgumentException("Expense cost cannot be negative");
        }
        int n = participants.size();
        long[] owedCents = new long[n];
        String mode = splitType == null ? "equal" : splitType.toLowerCase(Locale.ROOT);

        switch (mode) {
            case "equal" -> {
                long base = totalCents / n;
                long rem = totalCents % n;
                for (int i = 0; i < n; i++) {
                    owedCents[i] = base + (i < rem ? 1 : 0);
                }
            }
            case "exact" -> {
                long sum = 0;
                for (int i = 0; i < n; i++) {
                    owedCents[i] = toCents(participants.get(i).weight);
                    sum += owedCents[i];
                }
                if (Math.abs(sum - totalCents) > 1) {
                    throw new IllegalArgumentException(
                            "Exact split amounts (" + fromCents(sum) + ") must equal total (" + fromCents(totalCents) + ")"
                    );
                }
                if (sum != totalCents) {
                    owedCents[0] += (totalCents - sum);
                }
            }
            case "percent" -> {
                double totalPct = 0;
                for (SplitInput p : participants) totalPct += p.weight;
                if (Math.abs(totalPct - 100.0) > 0.05) {
                    throw new IllegalArgumentException("Percentages must sum to 100% (got " + round2(totalPct) + "%)");
                }
                long assigned = 0;
                double[] raw = new double[n];
                for (int i = 0; i < n; i++) {
                    raw[i] = (totalCents * participants.get(i).weight) / 100.0;
                    owedCents[i] = (long) Math.floor(raw[i]);
                    assigned += owedCents[i];
                }
                distributeRemainder(owedCents, raw, totalCents - assigned);
            }
            case "shares" -> {
                double totalShares = 0;
                for (SplitInput p : participants) {
                    if (p.weight < 0) throw new IllegalArgumentException("Shares cannot be negative");
                    totalShares += p.weight;
                }
                if (totalShares <= 0) {
                    throw new IllegalArgumentException("Total shares must be greater than zero");
                }
                long assigned = 0;
                double[] raw = new double[n];
                for (int i = 0; i < n; i++) {
                    raw[i] = (totalCents * participants.get(i).weight) / totalShares;
                    owedCents[i] = (long) Math.floor(raw[i]);
                    assigned += owedCents[i];
                }
                distributeRemainder(owedCents, raw, totalCents - assigned);
            }
            case "adjustment" -> {
                long adjSum = 0;
                long[] adjCents = new long[n];
                for (int i = 0; i < n; i++) {
                    adjCents[i] = toCents(participants.get(i).weight);
                    adjSum += adjCents[i];
                }
                long remaining = totalCents - adjSum;
                if (remaining < 0) {
                    throw new IllegalArgumentException("Adjustments exceed total expense amount");
                }
                long base = remaining / n;
                long rem = remaining % n;
                for (int i = 0; i < n; i++) {
                    owedCents[i] = adjCents[i] + base + (i < rem ? 1 : 0);
                }
            }
            default -> throw new IllegalArgumentException("Unsupported split type: " + splitType);
        }

        List<ExpenseShare> out = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            SplitInput p = participants.get(i);
            ExpenseShare s = new ExpenseShare();
            s.userId = p.userId;
            s.paidShare = round2(p.paid);
            s.owedShare = fromCents(owedCents[i]);
            s.inputWeight = round2(p.weight);
            out.add(s);
        }
        return out;
    }

    /**
     * Exact Splitwise Itemize calculation:
     * Shared items split evenly across assigned members; tax and tip are distributed
     * proportionally to each person's item subtotal.
     */
    public static List<ExpenseShare> computeItemizedSplits(
            List<ExpenseItem> items,
            double taxAmount,
            double tipAmount,
            Map<String, Double> paidByUser,
            List<String> fallbackParticipants
    ) {
        if (items == null || items.isEmpty()) {
            throw new IllegalArgumentException("At least one item is required for itemized mode");
        }
        Map<String, Long> itemSubtotals = new LinkedHashMap<>();
        if (fallbackParticipants != null) {
            for (String uid : fallbackParticipants) itemSubtotals.put(uid, 0L);
        }
        if (paidByUser != null) {
            for (String uid : paidByUser.keySet()) itemSubtotals.putIfAbsent(uid, 0L);
        }

        long itemsTotalCents = 0;
        for (ExpenseItem item : items) {
            long lineCents = toCents(item.price * Math.max(1, item.quantity));
            itemsTotalCents += lineCents;
            List<String> assignees = (item.assignedUserIds != null && !item.assignedUserIds.isEmpty())
                    ? item.assignedUserIds
                    : fallbackParticipants;
            if (assignees == null || assignees.isEmpty()) {
                throw new IllegalArgumentException("Item '" + item.name + "' must be assigned to at least one person");
            }
            for (String uid : assignees) itemSubtotals.putIfAbsent(uid, 0L);
            long perPerson = lineCents / assignees.size();
            long rem = lineCents % assignees.size();
            for (int i = 0; i < assignees.size(); i++) {
                String uid = assignees.get(i);
                itemSubtotals.put(uid, itemSubtotals.get(uid) + perPerson + (i < rem ? 1 : 0));
            }
        }

        long taxCents = toCents(taxAmount);
        long tipCents = toCents(tipAmount);
        long extrasCents = taxCents + tipCents;

        List<String> users = new ArrayList<>(itemSubtotals.keySet());
        int n = users.size();
        long[] owedCents = new long[n];
        double[] rawExtras = new double[n];
        long assignedExtras = 0;

        for (int i = 0; i < n; i++) {
            String uid = users.get(i);
            long sub = itemSubtotals.get(uid);
            double extra = itemsTotalCents > 0
                    ? (extrasCents * (double) sub) / itemsTotalCents
                    : (double) extrasCents / n;
            long extraFloor = (long) Math.floor(extra);
            rawExtras[i] = extra;
            owedCents[i] = sub + extraFloor;
            assignedExtras += extraFloor;
        }
        distributeRemainder(owedCents, rawExtras, extrasCents - assignedExtras);

        List<ExpenseShare> shares = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            String uid = users.get(i);
            ExpenseShare s = new ExpenseShare();
            s.userId = uid;
            s.paidShare = round2(paidByUser != null ? paidByUser.getOrDefault(uid, 0.0) : 0.0);
            s.owedShare = fromCents(owedCents[i]);
            s.inputWeight = fromCents(itemSubtotals.get(uid));
            shares.add(s);
        }
        return shares;
    }

    /**
     * Computes net balance per user in targetCurrency (or per currency if targetCurrency == null).
     * Positive balance => user is owed money. Negative balance => user owes money.
     */
    public static Map<String, Double> computeNetBalances(
            Collection<Expense> expenses,
            String groupIdFilter,
            String targetCurrency
    ) {
        Map<String, Long> netCents = new LinkedHashMap<>();
        for (Expense e : expenses) {
            if (e.deleted) continue;
            if (groupIdFilter != null && !Objects.equals(nullToEmpty(e.groupId), groupIdFilter)) continue;
            for (ExpenseShare s : e.shares) {
                double paid = targetCurrency != null
                        ? CurrencyService.convert(s.paidShare, e.currencyCode, targetCurrency)
                        : s.paidShare;
                double owed = targetCurrency != null
                        ? CurrencyService.convert(s.owedShare, e.currencyCode, targetCurrency)
                        : s.owedShare;
                long delta = toCents(paid) - toCents(owed);
                netCents.merge(s.userId, delta, Long::sum);
            }
        }
        Map<String, Double> result = new LinkedHashMap<>();
        for (Map.Entry<String, Long> entry : netCents.entrySet()) {
            result.put(entry.getKey(), fromCents(entry.getValue()));
        }
        return result;
    }

    /**
     * Computes pairwise balances (fromUser owes toUser) without simplification,
     * useful when a group has Simplify Debts disabled.
     */
    public static List<DebtEdge> computePairwiseDebts(
            Collection<Expense> expenses,
            String groupIdFilter,
            String targetCurrency
    ) {
        Map<String, Long> pairCents = new LinkedHashMap<>();
        for (Expense e : expenses) {
            if (e.deleted) continue;
            if (groupIdFilter != null && !Objects.equals(nullToEmpty(e.groupId), groupIdFilter)) continue;

            // Net within this single expense
            Map<String, Long> expNet = new LinkedHashMap<>();
            for (ExpenseShare s : e.shares) {
                double paid = targetCurrency != null
                        ? CurrencyService.convert(s.paidShare, e.currencyCode, targetCurrency)
                        : s.paidShare;
                double owed = targetCurrency != null
                        ? CurrencyService.convert(s.owedShare, e.currencyCode, targetCurrency)
                        : s.owedShare;
                expNet.merge(s.userId, toCents(paid) - toCents(owed), Long::sum);
            }
            List<DebtEdge> localEdges = simplifyFromNetCents(expNet, targetCurrency != null ? targetCurrency : e.currencyCode);
            for (DebtEdge edge : localEdges) {
                String a = edge.fromUserId;
                String b = edge.toUserId;
                long amt = toCents(edge.amount);
                if (a.compareTo(b) < 0) {
                    pairCents.merge(a + "->" + b, amt, Long::sum);
                } else {
                    pairCents.merge(b + "->" + a, -amt, Long::sum);
                }
            }
        }
        List<DebtEdge> edges = new ArrayList<>();
        String cur = targetCurrency != null ? targetCurrency : "USD";
        for (Map.Entry<String, Long> entry : pairCents.entrySet()) {
            long val = entry.getValue();
            if (Math.abs(val) < 1) continue;
            String[] parts = entry.getKey().split("->", 2);
            DebtEdge edge = new DebtEdge();
            edge.currencyCode = cur;
            if (val > 0) {
                edge.fromUserId = parts[0];
                edge.toUserId = parts[1];
                edge.amount = fromCents(val);
            } else {
                edge.fromUserId = parts[1];
                edge.toUserId = parts[0];
                edge.amount = fromCents(-val);
            }
            edges.add(edge);
        }
        return edges;
    }

    /**
     * Splitwise Debt Simplification (minimum cash flow greedy matching of max debtor and max creditor).
     */
    public static List<DebtEdge> simplifyDebts(
            Collection<Expense> expenses,
            String groupIdFilter,
            String targetCurrency
    ) {
        Map<String, Double> net = computeNetBalances(expenses, groupIdFilter, targetCurrency);
        Map<String, Long> netCents = new LinkedHashMap<>();
        for (Map.Entry<String, Double> e : net.entrySet()) {
            long c = toCents(e.getValue());
            if (c != 0) netCents.put(e.getKey(), c);
        }
        return simplifyFromNetCents(netCents, targetCurrency != null ? targetCurrency : "USD");
    }

    private static List<DebtEdge> simplifyFromNetCents(Map<String, Long> netCents, String currencyCode) {
        List<Map.Entry<String, Long>> debtors = new ArrayList<>();
        List<Map.Entry<String, Long>> creditors = new ArrayList<>();
        for (Map.Entry<String, Long> e : netCents.entrySet()) {
            if (e.getValue() < 0) debtors.add(new AbstractMap.SimpleEntry<>(e.getKey(), -e.getValue()));
            else if (e.getValue() > 0) creditors.add(new AbstractMap.SimpleEntry<>(e.getKey(), e.getValue()));
        }
        debtors.sort((a, b) -> Long.compare(b.getValue(), a.getValue()));
        creditors.sort((a, b) -> Long.compare(b.getValue(), a.getValue()));

        List<DebtEdge> edges = new ArrayList<>();
        int i = 0, j = 0;
        while (i < debtors.size() && j < creditors.size()) {
            var debtor = debtors.get(i);
            var creditor = creditors.get(j);
            long settle = Math.min(debtor.getValue(), creditor.getValue());
            if (settle > 0) {
                DebtEdge edge = new DebtEdge();
                edge.fromUserId = debtor.getKey();
                edge.toUserId = creditor.getKey();
                edge.amount = fromCents(settle);
                edge.currencyCode = currencyCode;
                edges.add(edge);
            }
            debtor.setValue(debtor.getValue() - settle);
            creditor.setValue(creditor.getValue() - settle);
            if (debtor.getValue() == 0) i++;
            if (creditor.getValue() == 0) j++;
        }
        return edges;
    }

    public static String nextDate(String currentDate, String interval) {
        if (interval == null || interval.equalsIgnoreCase("none") || interval.isBlank()) return "";
        LocalDate d = LocalDate.parse(currentDate);
        LocalDate next = switch (interval.toLowerCase(Locale.ROOT)) {
            case "weekly" -> d.plusWeeks(1);
            case "biweekly" -> d.plusWeeks(2);
            case "monthly" -> d.plusMonths(1);
            case "yearly" -> d.plusYears(1);
            default -> null;
        };
        return next == null ? "" : next.toString();
    }

    private static void distributeRemainder(long[] cents, double[] raw, long remainder) {
        if (remainder <= 0) return;
        Integer[] order = new Integer[cents.length];
        for (int i = 0; i < cents.length; i++) order[i] = i;
        Arrays.sort(order, (a, b) -> Double.compare(raw[b] - cents[b], raw[a] - cents[a]));
        for (int k = 0; k < remainder && k < order.length; k++) {
            cents[order[k]] += 1;
        }
    }

    public static long toCents(double v) {
        return BigDecimal.valueOf(v).multiply(BigDecimal.valueOf(100))
                .setScale(0, RoundingMode.HALF_UP).longValue();
    }

    public static double fromCents(long c) {
        return BigDecimal.valueOf(c).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP).doubleValue();
    }

    public static double round2(double v) {
        return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }
}
