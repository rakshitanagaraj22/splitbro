package splitbro.model;

import java.util.*;

/**
 * Domain models mirroring and extending Splitwise v3.0 entities + Pro capabilities.
 */
public final class Models {
    private Models() {}

    public static final class User {
        public String id;
        public String name;
        public String email;
        public String passwordHash;
        public String avatarColor;
        public String defaultCurrency = "USD";
        public String language = "en";
        public String theme = "dark";
        public boolean proEnabled = true;

        public Map<String, Object> toMap(boolean includeSecret) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("name", name);
            m.put("email", email);
            if (includeSecret) m.put("passwordHash", passwordHash);
            m.put("avatarColor", avatarColor);
            m.put("defaultCurrency", defaultCurrency);
            m.put("language", language);
            m.put("theme", theme);
            m.put("proEnabled", proEnabled);
            return m;
        }
    }

    public static final class Group {
        public String id;
        public String name;
        public String type = "trip"; // home, trip, couple, event, other
        public boolean simplifyDebts = true;
        public String defaultCurrency = "USD";
        public List<String> memberIds = new ArrayList<>();
        public boolean deleted = false;
        public String createdAt;

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("name", name);
            m.put("type", type);
            m.put("simplifyDebts", simplifyDebts);
            m.put("defaultCurrency", defaultCurrency);
            m.put("memberIds", memberIds);
            m.put("deleted", deleted);
            m.put("createdAt", createdAt);
            return m;
        }
    }

    public static final class ExpenseShare {
        public String userId;
        public double paidShare;
        public double owedShare;
        public double inputWeight; // percent, shares, or adjustment value

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("userId", userId);
            m.put("paidShare", paidShare);
            m.put("owedShare", owedShare);
            m.put("inputWeight", inputWeight);
            return m;
        }
    }

    public static final class ExpenseItem {
        public String id;
        public String name;
        public double price;
        public int quantity = 1;
        public List<String> assignedUserIds = new ArrayList<>();

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("name", name);
            m.put("price", price);
            m.put("quantity", quantity);
            m.put("assignedUserIds", assignedUserIds);
            return m;
        }
    }

    public static final class Comment {
        public String id;
        public String userId;
        public String content;
        public String createdAt;

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("userId", userId);
            m.put("content", content);
            m.put("createdAt", createdAt);
            return m;
        }
    }

    public static final class Expense {
        public String id;
        public String groupId; // null or "" for non-group friend expense
        public String description;
        public double cost;
        public String currencyCode = "USD";
        public String category = "general";
        public String date; // YYYY-MM-DD
        public String splitType = "equal"; // equal, exact, percent, shares, adjustment, itemized
        public boolean isPayment = false;
        public String paymentMethod = ""; // cash, venmo, paypal, upi, bank
        public String paymentReference = "";
        public String repeatInterval = "none"; // none, weekly, biweekly, monthly, yearly
        public String nextRepeatDate = "";
        public String notes = "";
        public String receiptText = "";
        public String receiptImageData = ""; // optional base64 thumbnail/preview
        public double taxAmount = 0.0;
        public double tipAmount = 0.0;
        public boolean deleted = false;
        public String createdBy;
        public String createdAt;
        public String updatedAt;
        public List<ExpenseShare> shares = new ArrayList<>();
        public List<ExpenseItem> items = new ArrayList<>();
        public List<Comment> comments = new ArrayList<>();

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("groupId", groupId);
            m.put("description", description);
            m.put("cost", cost);
            m.put("currencyCode", currencyCode);
            m.put("category", category);
            m.put("date", date);
            m.put("splitType", splitType);
            m.put("isPayment", isPayment);
            m.put("paymentMethod", paymentMethod);
            m.put("paymentReference", paymentReference);
            m.put("repeatInterval", repeatInterval);
            m.put("nextRepeatDate", nextRepeatDate);
            m.put("notes", notes);
            m.put("receiptText", receiptText);
            m.put("receiptImageData", receiptImageData);
            m.put("taxAmount", taxAmount);
            m.put("tipAmount", tipAmount);
            m.put("deleted", deleted);
            m.put("createdBy", createdBy);
            m.put("createdAt", createdAt);
            m.put("updatedAt", updatedAt);
            List<Map<String, Object>> shareMaps = new ArrayList<>();
            for (ExpenseShare s : shares) shareMaps.add(s.toMap());
            m.put("shares", shareMaps);
            List<Map<String, Object>> itemMaps = new ArrayList<>();
            for (ExpenseItem it : items) itemMaps.add(it.toMap());
            m.put("items", itemMaps);
            List<Map<String, Object>> cMaps = new ArrayList<>();
            for (Comment c : comments) cMaps.add(c.toMap());
            m.put("comments", cMaps);
            return m;
        }
    }

    public static final class DefaultSplit {
        public String id;
        public String targetType; // "group" or "friend"
        public String targetId;
        public String name;
        public String splitType; // equal, exact, percent, shares, adjustment
        public Map<String, Double> weights = new LinkedHashMap<>();

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("targetType", targetType);
            m.put("targetId", targetId);
            m.put("name", name);
            m.put("splitType", splitType);
            m.put("weights", weights);
            return m;
        }
    }

    public static final class ActivityLog {
        public String id;
        public String actorId;
        public String action; // expense_created, expense_updated, expense_deleted, expense_restored, payment_recorded, comment_added, group_created, default_split_saved, currency_converted
        public String targetId;
        public String summary;
        public String createdAt;

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("actorId", actorId);
            m.put("action", action);
            m.put("targetId", targetId);
            m.put("summary", summary);
            m.put("createdAt", createdAt);
            return m;
        }
    }

    public static final class DebtEdge {
        public String fromUserId;
        public String toUserId;
        public double amount;
        public String currencyCode;

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("fromUserId", fromUserId);
            m.put("toUserId", toUserId);
            m.put("amount", amount);
            m.put("currencyCode", currencyCode);
            return m;
        }
    }
}
