package splitbro.store;

import splitbro.model.Models.*;
import splitbro.service.CurrencyService;
import splitbro.service.SplitCalculator;
import splitbro.util.Json;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantReadWriteLock;

/**
 * Thread-safe persistent JSON datastore for SplitBro (Splitwise + Pro).
 */
public final class DataStore {
    private final Path dbPath;
    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();

    private final Map<String, User> users = new LinkedHashMap<>();
    private final Map<String, Set<String>> friendships = new LinkedHashMap<>();
    private final Map<String, Group> groups = new LinkedHashMap<>();
    private final Map<String, Expense> expenses = new LinkedHashMap<>();
    private final Map<String, DefaultSplit> defaultSplits = new LinkedHashMap<>();
    private final List<ActivityLog> activities = new ArrayList<>();
    private final Map<String, String> sessions = new ConcurrentHashMap<>();

    public DataStore(Path dbPath) {
        this.dbPath = dbPath;
        loadOrSeed();
    }

    public static String hashPassword(String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] bytes = md.digest(("splitbro-salt:" + raw).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : bytes) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private void loadOrSeed() {
        lock.writeLock().lock();
        try {
            if (Files.exists(dbPath)) {
                String raw = Files.readString(dbPath, StandardCharsets.UTF_8);
                if (!raw.isBlank()) {
                    loadFromJson(Json.parseObject(raw));
                    processRecurringInternal();
                    return;
                }
            }
            seedDemoData();
            saveInternal();
        } catch (Exception e) {
            throw new RuntimeException("Failed to initialize DataStore: " + e.getMessage(), e);
        } finally {
            lock.writeLock().unlock();
        }
    }

    private void seedDemoData() {
        users.clear();
        friendships.clear();
        groups.clear();
        expenses.clear();
        defaultSplits.clear();
        activities.clear();

        User alex = makeUser("u_alex", "Alex Rivera", "alex@splitbro.app", "demo1234", "#10b981", "USD");
        User maya = makeUser("u_maya", "Maya Chen", "maya@splitbro.app", "demo1234", "#6366f1", "USD");

        for (User u : List.of(alex, maya)) {
            users.put(u.id, u);
            friendships.put(u.id, new LinkedHashSet<>());
        }
        linkFriends("u_alex", "u_maya");

        Group shared = new Group();
        shared.id = "g_demo";
        shared.name = "Apartment & Trips";
        shared.type = "home";
        shared.simplifyDebts = true;
        shared.defaultCurrency = "USD";
        shared.memberIds.addAll(List.of("u_alex", "u_maya"));
        shared.createdAt = LocalDate.now().minusDays(30).toString();
        groups.put(shared.id, shared);

        // 1 Saved Default Split (Pro)
        DefaultSplit dsCouple = new DefaultSplit();
        dsCouple.id = "ds_1";
        dsCouple.targetType = "group";
        dsCouple.targetId = "g_demo";
        dsCouple.name = "60 / 40 Default Ratio";
        dsCouple.splitType = "percent";
        dsCouple.weights.put("u_alex", 60.0);
        dsCouple.weights.put("u_maya", 40.0);
        defaultSplits.put(dsCouple.id, dsCouple);

        LocalDate today = LocalDate.now();

        // Demo Data 1: Itemized Receipt Dinner
        ExpenseItem item1 = item("it_1", "Truffle Ramen", 18.50, 2, List.of("u_alex", "u_maya"));
        ExpenseItem item2 = item("it_2", "Matcha Tiramisu", 14.00, 1, List.of("u_alex"));
        addSeedItemizedExpense("exp_demo_1", "g_demo", "Izakaya Neon Dinner", "USD", "food",
                today.minusDays(2).toString(), 4.59, 9.18,
                "IZAKAYA NEON\n" + today.minusDays(2) + "\n2x Truffle Ramen 37.00\nMatcha Tiramisu 14.00\nTax 4.59\nTip 9.18\nTotal 64.77",
                "u_maya", Map.of("u_maya", 64.77),
                List.of(item1, item2), List.of("u_alex", "u_maya"));

        // Demo Data 2: Multi-currency Hotel Booking
        addSeedExpense("exp_demo_2", "g_demo", "Boutique Hotel Stay", 240.00, "EUR", "travel",
                today.minusDays(10).toString(), "percent", false, "",
                "none", "", "Paid at check-in (60/40 split)", "", 0, 0, "u_alex",
                List.of(
                        input("u_alex", 240.0, 60.0),
                        input("u_maya", 0.0, 40.0)
                ), List.of());

        Comment c1 = new Comment();
        c1.id = "c_1";
        c1.userId = "u_maya";
        c1.content = "Added the itemized dinner receipt!";
        c1.createdAt = Instant.now().minusSeconds(3600).toString();
        expenses.get("exp_demo_1").comments.add(c1);

        logActivity("u_maya", "expense_created", "exp_demo_1", "Added itemized expense Izakaya Neon Dinner ($64.77)");
        logActivity("u_alex", "expense_created", "exp_demo_2", "Added Boutique Hotel Stay (€240.00)");
    }

    private User makeUser(String id, String name, String email, String pass, String color, String cur) {
        User u = new User();
        u.id = id;
        u.name = name;
        u.email = email;
        u.passwordHash = hashPassword(pass);
        u.avatarColor = color;
        u.defaultCurrency = cur;
        u.language = "en";
        u.theme = "dark";
        u.proEnabled = true;
        return u;
    }

    private SplitCalculator.SplitInput input(String uid, double paid, double weight) {
        SplitCalculator.SplitInput si = new SplitCalculator.SplitInput();
        si.userId = uid;
        si.paid = paid;
        si.weight = weight;
        return si;
    }

    private ExpenseItem item(String id, String name, double price, int qty, List<String> assignees) {
        ExpenseItem it = new ExpenseItem();
        it.id = id;
        it.name = name;
        it.price = price;
        it.quantity = qty;
        it.assignedUserIds.addAll(assignees);
        return it;
    }

    private void addSeedExpense(
            String id, String groupId, String desc, double cost, String cur, String cat,
            String date, String splitType, boolean isPay, String payMethod,
            String repeat, String nextRepeat, String notes, String receiptText,
            double tax, double tip, String createdBy,
            List<SplitCalculator.SplitInput> inputs, List<ExpenseItem> items
    ) {
        Expense e = new Expense();
        e.id = id;
        e.groupId = groupId;
        e.description = desc;
        e.cost = cost;
        e.currencyCode = cur;
        e.category = cat;
        e.date = date;
        e.splitType = splitType;
        e.isPayment = isPay;
        e.paymentMethod = payMethod;
        e.repeatInterval = repeat;
        e.nextRepeatDate = nextRepeat;
        e.notes = notes;
        e.receiptText = receiptText;
        e.taxAmount = tax;
        e.tipAmount = tip;
        e.createdBy = createdBy;
        e.createdAt = date + "T12:00:00Z";
        e.updatedAt = e.createdAt;
        e.shares = SplitCalculator.computeStandardSplits(cost, splitType, inputs);
        e.items.addAll(items);
        expenses.put(e.id, e);
    }

    private void addSeedItemizedExpense(
            String id, String groupId, String desc, String cur, String cat, String date,
            double tax, double tip, String receiptText, String createdBy,
            Map<String, Double> paidBy, List<ExpenseItem> items, List<String> participants
    ) {
        Expense e = new Expense();
        e.id = id;
        e.groupId = groupId;
        e.description = desc;
        e.currencyCode = cur;
        e.category = cat;
        e.date = date;
        e.splitType = "itemized";
        e.receiptText = receiptText;
        e.taxAmount = tax;
        e.tipAmount = tip;
        e.createdBy = createdBy;
        e.createdAt = date + "T19:30:00Z";
        e.updatedAt = e.createdAt;
        e.items.addAll(items);
        e.shares = SplitCalculator.computeItemizedSplits(items, tax, tip, paidBy, participants);
        double total = 0;
        for (ExpenseShare s : e.shares) total += s.owedShare;
        e.cost = SplitCalculator.round2(total);
        expenses.put(e.id, e);
    }

    private void linkFriends(String a, String b) {
        friendships.computeIfAbsent(a, k -> new LinkedHashSet<>()).add(b);
        friendships.computeIfAbsent(b, k -> new LinkedHashSet<>()).add(a);
    }

    private void logActivity(String actorId, String action, String targetId, String summary) {
        ActivityLog log = new ActivityLog();
        log.id = "act_" + UUID.randomUUID().toString().substring(0, 8);
        log.actorId = actorId;
        log.action = action;
        log.targetId = targetId;
        log.summary = summary;
        log.createdAt = Instant.now().toString();
        activities.add(0, log);
        if (activities.size() > 250) {
            activities.subList(250, activities.size()).clear();
        }
    }

    public User authenticate(String token) {
        lock.readLock().lock();
        try {
            if (token != null && sessions.containsKey(token)) {
                User u = users.get(sessions.get(token));
                if (u != null) return u;
            }
            return users.get("u_alex"); // default demo session
        } finally {
            lock.readLock().unlock();
        }
    }

    public Map<String, Object> login(String email, String password) {
        lock.readLock().lock();
        try {
            String normalized = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
            String hash = hashPassword(password == null ? "" : password);
            for (User u : users.values()) {
                if (u.email.equalsIgnoreCase(normalized) && u.passwordHash.equals(hash)) {
                    String token = "tok_" + UUID.randomUUID().toString().replace("-", "");
                    sessions.put(token, u.id);
                    Map<String, Object> res = new LinkedHashMap<>();
                    res.put("token", token);
                    res.put("user", u.toMap(false));
                    return res;
                }
            }
            throw new IllegalArgumentException("Invalid email or password");
        } finally {
            lock.readLock().unlock();
        }
    }

    public Map<String, Object> switchDemoUser(String userId) {
        lock.readLock().lock();
        try {
            User u = users.get(userId);
            if (u == null) throw new IllegalArgumentException("User not found");
            String token = "tok_" + UUID.randomUUID().toString().replace("-", "");
            sessions.put(token, u.id);
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("token", token);
            res.put("user", u.toMap(false));
            return res;
        } finally {
            lock.readLock().unlock();
        }
    }

    public Map<String, Object> signup(String name, String email, String password, String currency) {
        lock.writeLock().lock();
        try {
            String normalized = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
            if (name == null || name.isBlank() || normalized.isBlank() || password == null || password.length() < 4) {
                throw new IllegalArgumentException("Name, valid email, and password (4+ chars) are required");
            }
            for (User existing : users.values()) {
                if (existing.email.equalsIgnoreCase(normalized)) {
                    throw new IllegalArgumentException("An account with this email already exists");
                }
            }
            String[] palette = {"#10b981", "#6366f1", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6"};
            User u = makeUser(
                    "u_" + UUID.randomUUID().toString().substring(0, 8),
                    name.trim(),
                    normalized,
                    password,
                    palette[users.size() % palette.length],
                    CurrencyService.isSupported(currency) ? currency.toUpperCase(Locale.ROOT) : "USD"
            );
            users.put(u.id, u);
            friendships.put(u.id, new LinkedHashSet<>());
            String token = "tok_" + UUID.randomUUID().toString().replace("-", "");
            sessions.put(token, u.id);
            saveInternal();
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("token", token);
            res.put("user", u.toMap(false));
            return res;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public User updateSettings(String userId, Map<String, Object> body) {
        lock.writeLock().lock();
        try {
            User u = users.get(userId);
            if (u == null) throw new IllegalArgumentException("User not found");
            if (body.containsKey("name")) u.name = Json.str(body, "name", u.name).trim();
            if (body.containsKey("defaultCurrency")) {
                String cur = Json.str(body, "defaultCurrency", u.defaultCurrency).toUpperCase(Locale.ROOT);
                if (CurrencyService.isSupported(cur)) u.defaultCurrency = cur;
            }
            if (body.containsKey("language")) u.language = Json.str(body, "language", u.language);
            if (body.containsKey("theme")) u.theme = Json.str(body, "theme", u.theme);
            saveInternal();
            return u;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public User addFriend(String currentUserId, String name, String email) {
        lock.writeLock().lock();
        try {
            String cleanEmail = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
            String cleanName = name == null ? "" : name.trim();
            if (cleanName.isBlank()) throw new IllegalArgumentException("Friend name is required");
            if (cleanEmail.isBlank()) {
                cleanEmail = cleanName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "") + "@friend.local";
            }
            User target = null;
            for (User u : users.values()) {
                if (u.email.equalsIgnoreCase(cleanEmail)) {
                    target = u;
                    break;
                }
            }
            if (target == null) {
                String[] palette = {"#10b981", "#6366f1", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6"};
                target = makeUser(
                        "u_" + UUID.randomUUID().toString().substring(0, 8),
                        cleanName,
                        cleanEmail,
                        "demo1234",
                        palette[users.size() % palette.length],
                        users.get(currentUserId).defaultCurrency
                );
                users.put(target.id, target);
                friendships.put(target.id, new LinkedHashSet<>());
            }
            if (target.id.equals(currentUserId)) {
                throw new IllegalArgumentException("You cannot add yourself as a friend");
            }
            linkFriends(currentUserId, target.id);
            logActivity(currentUserId, "friend_added", target.id, "Added " + target.name + " as a friend");
            saveInternal();
            return target;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public void removeFriend(String currentUserId, String friendId) {
        lock.writeLock().lock();
        try {
            friendships.getOrDefault(currentUserId, Set.of()).remove(friendId);
            friendships.getOrDefault(friendId, Set.of()).remove(currentUserId);
            saveInternal();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Group saveGroup(String currentUserId, Map<String, Object> body, String existingGroupId) {
        lock.writeLock().lock();
        try {
            Group g = existingGroupId != null ? groups.get(existingGroupId) : new Group();
            if (existingGroupId != null && g == null) throw new IllegalArgumentException("Group not found");
            if (existingGroupId == null) {
                g.id = "g_" + UUID.randomUUID().toString().substring(0, 8);
                g.createdAt = LocalDate.now().toString();
            }
            g.name = Json.str(body, "name", g.name).trim();
            if (g.name.isBlank()) throw new IllegalArgumentException("Group name is required");
            g.type = Json.str(body, "type", g.type == null ? "trip" : g.type);
            g.simplifyDebts = Json.bool(body, "simplifyDebts", g.simplifyDebts);
            String cur = Json.str(body, "defaultCurrency", g.defaultCurrency == null ? "USD" : g.defaultCurrency).toUpperCase(Locale.ROOT);
            if (CurrencyService.isSupported(cur)) g.defaultCurrency = cur;
            if (body.containsKey("memberIds")) {
                List<Object> ids = Json.asList(body.get("memberIds"));
                Set<String> clean = new LinkedHashSet<>();
                clean.add(currentUserId);
                for (Object o : ids) {
                    String uid = String.valueOf(o);
                    if (users.containsKey(uid)) clean.add(uid);
                }
                g.memberIds = new ArrayList<>(clean);
            } else if (!g.memberIds.contains(currentUserId)) {
                g.memberIds.add(currentUserId);
            }
            // Link group members as friends for smooth UX
            for (String m1 : g.memberIds) {
                for (String m2 : g.memberIds) {
                    if (!m1.equals(m2)) linkFriends(m1, m2);
                }
            }
            groups.put(g.id, g);
            logActivity(currentUserId, existingGroupId == null ? "group_created" : "group_updated", g.id,
                    (existingGroupId == null ? "Created" : "Updated") + " group " + g.name);
            saveInternal();
            return g;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Group toggleGroupDeleted(String currentUserId, String groupId, boolean deleted) {
        lock.writeLock().lock();
        try {
            Group g = groups.get(groupId);
            if (g == null) throw new IllegalArgumentException("Group not found");
            g.deleted = deleted;
            logActivity(currentUserId, deleted ? "group_deleted" : "group_restored", g.id,
                    (deleted ? "Deleted" : "Restored") + " group " + g.name);
            saveInternal();
            return g;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Expense saveExpense(String currentUserId, Map<String, Object> body, String existingExpenseId) {
        lock.writeLock().lock();
        try {
            boolean isNew = existingExpenseId == null;
            Expense e = isNew ? new Expense() : expenses.get(existingExpenseId);
            if (!isNew && e == null) throw new IllegalArgumentException("Expense not found");
            if (isNew) {
                e.id = "exp_" + UUID.randomUUID().toString().substring(0, 8);
                e.createdBy = currentUserId;
                e.createdAt = Instant.now().toString();
            }
            e.groupId = Json.str(body, "groupId", "");
            e.description = Json.str(body, "description", "").trim();
            if (e.description.isBlank()) throw new IllegalArgumentException("Description is required");
            e.currencyCode = Json.str(body, "currencyCode", "USD").toUpperCase(Locale.ROOT);
            if (!CurrencyService.isSupported(e.currencyCode)) e.currencyCode = "USD";
            e.category = Json.str(body, "category", "general");
            e.date = Json.str(body, "date", LocalDate.now().toString());
            e.splitType = Json.str(body, "splitType", "equal").toLowerCase(Locale.ROOT);
            e.isPayment = Json.bool(body, "isPayment", false);
            e.paymentMethod = Json.str(body, "paymentMethod", "");
            e.paymentReference = Json.str(body, "paymentReference", "");
            e.repeatInterval = Json.str(body, "repeatInterval", "none").toLowerCase(Locale.ROOT);
            e.nextRepeatDate = SplitCalculator.nextDate(e.date, e.repeatInterval);
            e.notes = Json.str(body, "notes", "");
            e.receiptText = Json.str(body, "receiptText", "");
            e.receiptImageData = Json.str(body, "receiptImageData", "");
            e.taxAmount = Json.dbl(body, "taxAmount", 0.0);
            e.tipAmount = Json.dbl(body, "tipAmount", 0.0);
            e.updatedAt = Instant.now().toString();

            if (e.splitType.equals("itemized")) {
                List<ExpenseItem> parsedItems = new ArrayList<>();
                for (Object obj : Json.asList(body.get("items"))) {
                    Map<String, Object> im = Json.asMap(obj);
                    ExpenseItem it = new ExpenseItem();
                    it.id = Json.str(im, "id", "it_" + UUID.randomUUID().toString().substring(0, 6));
                    it.name = Json.str(im, "name", "Item");
                    it.price = Json.dbl(im, "price", 0.0);
                    it.quantity = Math.max(1, (int) Json.lng(im, "quantity", 1));
                    for (Object uid : Json.asList(im.get("assignedUserIds"))) {
                        it.assignedUserIds.add(String.valueOf(uid));
                    }
                    parsedItems.add(it);
                }
                Map<String, Double> paidMap = new LinkedHashMap<>();
                List<String> participants = new ArrayList<>();
                for (Object obj : Json.asList(body.get("shares"))) {
                    Map<String, Object> sm = Json.asMap(obj);
                    String uid = Json.str(sm, "userId", "");
                    if (!uid.isBlank()) {
                        participants.add(uid);
                        paidMap.put(uid, Json.dbl(sm, "paidShare", 0.0));
                    }
                }
                e.items = parsedItems;
                e.shares = SplitCalculator.computeItemizedSplits(parsedItems, e.taxAmount, e.tipAmount, paidMap, participants);
                double sumOwed = 0;
                for (ExpenseShare s : e.shares) sumOwed += s.owedShare;
                e.cost = SplitCalculator.round2(sumOwed);
            } else {
                e.cost = SplitCalculator.round2(Json.dbl(body, "cost", 0.0));
                List<SplitCalculator.SplitInput> inputs = new ArrayList<>();
                for (Object obj : Json.asList(body.get("shares"))) {
                    Map<String, Object> sm = Json.asMap(obj);
                    SplitCalculator.SplitInput si = new SplitCalculator.SplitInput();
                    si.userId = Json.str(sm, "userId", "");
                    si.paid = Json.dbl(sm, "paidShare", 0.0);
                    si.weight = Json.dbl(sm, "inputWeight", 0.0);
                    inputs.add(si);
                }
                e.items.clear();
                e.shares = SplitCalculator.computeStandardSplits(e.cost, e.splitType, inputs);
            }

            expenses.put(e.id, e);
            String act = e.isPayment ? "payment_recorded" : (isNew ? "expense_created" : "expense_updated");
            logActivity(currentUserId, act, e.id,
                    (e.isPayment ? "Recorded payment: " : (isNew ? "Added " : "Updated "))
                            + e.description + " (" + e.currencyCode + " " + String.format(Locale.US, "%.2f", e.cost) + ")");
            saveInternal();
            return e;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Expense setExpenseDeleted(String currentUserId, String expenseId, boolean deleted) {
        lock.writeLock().lock();
        try {
            Expense e = expenses.get(expenseId);
            if (e == null) throw new IllegalArgumentException("Expense not found");
            e.deleted = deleted;
            e.updatedAt = Instant.now().toString();
            logActivity(currentUserId, deleted ? "expense_deleted" : "expense_restored", e.id,
                    (deleted ? "Deleted " : "Restored ") + e.description);
            saveInternal();
            return e;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Expense convertExpenseCurrency(String currentUserId, String expenseId, String targetCurrency) {
        lock.writeLock().lock();
        try {
            Expense e = expenses.get(expenseId);
            if (e == null) throw new IllegalArgumentException("Expense not found");
            String to = targetCurrency.toUpperCase(Locale.ROOT);
            if (!CurrencyService.isSupported(to)) throw new IllegalArgumentException("Unsupported currency: " + to);
            String from = e.currencyCode;
            if (from.equals(to)) return e;
            e.cost = CurrencyService.convert(e.cost, from, to);
            e.taxAmount = CurrencyService.convert(e.taxAmount, from, to);
            e.tipAmount = CurrencyService.convert(e.tipAmount, from, to);
            for (ExpenseShare s : e.shares) {
                s.paidShare = CurrencyService.convert(s.paidShare, from, to);
                s.owedShare = CurrencyService.convert(s.owedShare, from, to);
            }
            for (ExpenseItem it : e.items) {
                it.price = CurrencyService.convert(it.price, from, to);
            }
            e.currencyCode = to;
            e.updatedAt = Instant.now().toString();
            logActivity(currentUserId, "currency_converted", e.id,
                    "Converted " + e.description + " from " + from + " to " + to);
            saveInternal();
            return e;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Comment addComment(String currentUserId, String expenseId, String content) {
        lock.writeLock().lock();
        try {
            Expense e = expenses.get(expenseId);
            if (e == null) throw new IllegalArgumentException("Expense not found");
            if (content == null || content.isBlank()) throw new IllegalArgumentException("Comment cannot be empty");
            Comment c = new Comment();
            c.id = "c_" + UUID.randomUUID().toString().substring(0, 8);
            c.userId = currentUserId;
            c.content = content.trim();
            c.createdAt = Instant.now().toString();
            e.comments.add(c);
            logActivity(currentUserId, "comment_added", e.id, "Commented on " + e.description + ": \"" + c.content + "\"");
            saveInternal();
            return c;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public void deleteComment(String currentUserId, String expenseId, String commentId) {
        lock.writeLock().lock();
        try {
            Expense e = expenses.get(expenseId);
            if (e == null) throw new IllegalArgumentException("Expense not found");
            e.comments.removeIf(c -> c.id.equals(commentId));
            saveInternal();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public DefaultSplit saveDefaultSplit(String currentUserId, Map<String, Object> body) {
        lock.writeLock().lock();
        try {
            DefaultSplit ds = new DefaultSplit();
            ds.id = Json.str(body, "id", "");
            if (ds.id.isBlank()) ds.id = "ds_" + UUID.randomUUID().toString().substring(0, 8);
            ds.targetType = Json.str(body, "targetType", "group");
            ds.targetId = Json.str(body, "targetId", "");
            ds.name = Json.str(body, "name", "Default Split").trim();
            ds.splitType = Json.str(body, "splitType", "equal");
            Map<String, Object> wMap = Json.asMap(body.get("weights"));
            for (Map.Entry<String, Object> e : wMap.entrySet()) {
                if (e.getValue() instanceof Number n) ds.weights.put(e.getKey(), n.doubleValue());
            }
            // Replace any existing preset for same targetType+targetId if id not explicitly distinct
            defaultSplits.values().removeIf(existing ->
                    existing.targetType.equals(ds.targetType) && existing.targetId.equals(ds.targetId));
            defaultSplits.put(ds.id, ds);
            logActivity(currentUserId, "default_split_saved", ds.targetId, "Saved default split \"" + ds.name + "\"");
            saveInternal();
            return ds;
        } finally {
            lock.writeLock().unlock();
        }
    }

    public void deleteDefaultSplit(String id) {
        lock.writeLock().lock();
        try {
            defaultSplits.remove(id);
            saveInternal();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public int runDueRecurringExpenses(String currentUserId) {
        lock.writeLock().lock();
        try {
            int count = processRecurringInternal();
            if (count > 0) {
                logActivity(currentUserId, "recurring_processed", "", "Generated " + count + " due recurring expense(s)");
                saveInternal();
            }
            return count;
        } finally {
            lock.writeLock().unlock();
        }
    }

    private int processRecurringInternal() {
        int created = 0;
        LocalDate today = LocalDate.now();
        List<Expense> snapshot = new ArrayList<>(expenses.values());
        for (Expense template : snapshot) {
            if (template.deleted || template.repeatInterval == null || template.repeatInterval.equals("none")) continue;
            if (template.nextRepeatDate == null || template.nextRepeatDate.isBlank()) continue;
            int safety = 0;
            while (!template.nextRepeatDate.isBlank() && !LocalDate.parse(template.nextRepeatDate).isAfter(today) && safety++ < 6) {
                Expense copy = new Expense();
                copy.id = "exp_" + UUID.randomUUID().toString().substring(0, 8);
                copy.groupId = template.groupId;
                copy.description = template.description;
                copy.cost = template.cost;
                copy.currencyCode = template.currencyCode;
                copy.category = template.category;
                copy.date = template.nextRepeatDate;
                copy.splitType = template.splitType;
                copy.notes = template.notes + " (Recurring auto-entry)";
                copy.repeatInterval = "none";
                copy.createdBy = template.createdBy;
                copy.createdAt = Instant.now().toString();
                copy.updatedAt = copy.createdAt;
                for (ExpenseShare s : template.shares) {
                    ExpenseShare cs = new ExpenseShare();
                    cs.userId = s.userId;
                    cs.paidShare = s.paidShare;
                    cs.owedShare = s.owedShare;
                    cs.inputWeight = s.inputWeight;
                    copy.shares.add(cs);
                }
                expenses.put(copy.id, copy);
                template.nextRepeatDate = SplitCalculator.nextDate(template.nextRepeatDate, template.repeatInterval);
                created++;
            }
        }
        return created;
    }

    public Map<String, Object> buildBootstrap(User currentUser) {
        lock.readLock().lock();
        try {
            String cur = currentUser.defaultCurrency;
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("currentUser", currentUser.toMap(false));

            List<Map<String, Object>> userList = new ArrayList<>();
            for (User u : users.values()) userList.add(u.toMap(false));
            out.put("users", userList);

            Set<String> friendIds = friendships.getOrDefault(currentUser.id, Set.of());
            out.put("friendIds", new ArrayList<>(friendIds));

            List<Map<String, Object>> groupList = new ArrayList<>();
            for (Group g : groups.values()) {
                Map<String, Object> gm = g.toMap();
                List<DebtEdge> debts = g.simplifyDebts
                        ? SplitCalculator.simplifyDebts(expenses.values(), g.id, cur)
                        : SplitCalculator.computePairwiseDebts(expenses.values(), g.id, cur);
                List<Map<String, Object>> debtMaps = new ArrayList<>();
                for (DebtEdge de : debts) debtMaps.add(de.toMap());
                gm.put("debts", debtMaps);
                gm.put("netBalances", SplitCalculator.computeNetBalances(expenses.values(), g.id, cur));
                groupList.add(gm);
            }
            out.put("groups", groupList);

            List<Map<String, Object>> expList = new ArrayList<>();
            List<Expense> sortedExp = new ArrayList<>(expenses.values());
            sortedExp.sort((a, b) -> b.date.compareTo(a.date));
            for (Expense e : sortedExp) expList.add(e.toMap());
            out.put("expenses", expList);

            List<Map<String, Object>> dsList = new ArrayList<>();
            for (DefaultSplit ds : defaultSplits.values()) dsList.add(ds.toMap());
            out.put("defaultSplits", dsList);

            List<Map<String, Object>> actList = new ArrayList<>();
            for (ActivityLog a : activities) actList.add(a.toMap());
            out.put("activities", actList);

            // Overall balances for current user in default currency
            List<DebtEdge> overallSimplified = SplitCalculator.simplifyDebts(expenses.values(), null, cur);
            List<DebtEdge> overallPairwise = SplitCalculator.computePairwiseDebts(expenses.values(), null, cur);
            Map<String, Double> netAll = SplitCalculator.computeNetBalances(expenses.values(), null, cur);

            double myNet = netAll.getOrDefault(currentUser.id, 0.0);
            double youOwe = 0;
            double youAreOwed = 0;
            List<Map<String, Object>> friendBalances = new ArrayList<>();
            for (String fid : friendIds) {
                double balWithFriend = 0.0;
                for (DebtEdge edge : overallPairwise) {
                    if (edge.fromUserId.equals(fid) && edge.toUserId.equals(currentUser.id)) balWithFriend += edge.amount;
                    else if (edge.fromUserId.equals(currentUser.id) && edge.toUserId.equals(fid)) balWithFriend -= edge.amount;
                }
                balWithFriend = SplitCalculator.round2(balWithFriend);
                if (balWithFriend > 0) youAreOwed += balWithFriend;
                else if (balWithFriend < 0) youOwe += (-balWithFriend);
                Map<String, Object> fb = new LinkedHashMap<>();
                fb.put("friendId", fid);
                fb.put("balance", balWithFriend);
                fb.put("currencyCode", cur);
                friendBalances.add(fb);
            }

            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("currencyCode", cur);
            summary.put("totalBalance", SplitCalculator.round2(myNet));
            summary.put("youOwe", SplitCalculator.round2(youOwe));
            summary.put("youAreOwed", SplitCalculator.round2(youAreOwed));
            summary.put("friendBalances", friendBalances);
            List<Map<String, Object>> simpMaps = new ArrayList<>();
            for (DebtEdge de : overallSimplified) simpMaps.add(de.toMap());
            summary.put("simplifiedDebts", simpMaps);
            out.put("summary", summary);
            out.put("currencies", CurrencyService.listAll());
            return out;
        } finally {
            lock.readLock().unlock();
        }
    }

    public List<Map<String, Object>> searchExpenses(Map<String, String> params, String targetCurrency) {
        lock.readLock().lock();
        try {
            String q = params.getOrDefault("q", "").trim().toLowerCase(Locale.ROOT);
            String groupId = params.getOrDefault("groupId", "").trim();
            String friendId = params.getOrDefault("friendId", "").trim();
            String category = params.getOrDefault("category", "").trim();
            String splitType = params.getOrDefault("splitType", "").trim();
            String currency = params.getOrDefault("currency", "").trim().toUpperCase(Locale.ROOT);
            String fromDate = params.getOrDefault("from", "").trim();
            String toDate = params.getOrDefault("to", "").trim();
            double minAmt = parseDoubleOr(params.get("min"), -1);
            double maxAmt = parseDoubleOr(params.get("max"), -1);
            boolean includeDeleted = Boolean.parseBoolean(params.getOrDefault("includeDeleted", "false"));
            boolean onlyReceipts = Boolean.parseBoolean(params.getOrDefault("onlyReceipts", "false"));

            List<Map<String, Object>> matches = new ArrayList<>();
            List<Expense> sorted = new ArrayList<>(expenses.values());
            sorted.sort((a, b) -> b.date.compareTo(a.date));

            for (Expense e : sorted) {
                if (!includeDeleted && e.deleted) continue;
                if (!groupId.isEmpty() && !Objects.equals(e.groupId, groupId)) continue;
                if (!category.isEmpty() && !e.category.equalsIgnoreCase(category)) continue;
                if (!splitType.isEmpty() && !e.splitType.equalsIgnoreCase(splitType)) continue;
                if (!currency.isEmpty() && !e.currencyCode.equalsIgnoreCase(currency)) continue;
                if (!fromDate.isEmpty() && e.date.compareTo(fromDate) < 0) continue;
                if (!toDate.isEmpty() && e.date.compareTo(toDate) > 0) continue;
                if (onlyReceipts && e.receiptText.isBlank() && e.receiptImageData.isBlank() && e.items.isEmpty()) continue;

                double converted = CurrencyService.convert(e.cost, e.currencyCode, targetCurrency);
                if (minAmt >= 0 && converted < minAmt) continue;
                if (maxAmt >= 0 && converted > maxAmt) continue;

                if (!friendId.isEmpty()) {
                    boolean involved = false;
                    for (ExpenseShare s : e.shares) {
                        if (s.userId.equals(friendId)) { involved = true; break; }
                    }
                    if (!involved) continue;
                }

                if (!q.isEmpty()) {
                    StringBuilder hay = new StringBuilder();
                    hay.append(e.description).append(' ').append(e.notes).append(' ').append(e.receiptText).append(' ').append(e.category);
                    for (ExpenseItem it : e.items) hay.append(' ').append(it.name);
                    for (Comment c : e.comments) hay.append(' ').append(c.content);
                    for (ExpenseShare s : e.shares) {
                        User u = users.get(s.userId);
                        if (u != null) hay.append(' ').append(u.name);
                    }
                    if (!hay.toString().toLowerCase(Locale.ROOT).contains(q)) continue;
                }

                Map<String, Object> m = e.toMap();
                m.put("convertedCost", converted);
                m.put("convertedCurrency", targetCurrency);
                matches.add(m);
            }
            return matches;
        } finally {
            lock.readLock().unlock();
        }
    }

    public Map<String, Object> computeAnalytics(String userId, String groupId, String targetCurrency) {
        lock.readLock().lock();
        try {
            Map<String, Double> byCategory = new LinkedHashMap<>();
            Map<String, Double> byMonthTotal = new TreeMap<>();
            Map<String, Double> byMonthMyShare = new TreeMap<>();
            Map<String, Double> byGroup = new LinkedHashMap<>();
            Map<String, Double> paidByMember = new LinkedHashMap<>();
            double grandTotal = 0;
            double myTotalShare = 0;
            int expenseCount = 0;

            for (Expense e : expenses.values()) {
                if (e.deleted || e.isPayment) continue;
                if (groupId != null && !groupId.isBlank() && !Objects.equals(e.groupId, groupId)) continue;

                double amt = CurrencyService.convert(e.cost, e.currencyCode, targetCurrency);
                grandTotal += amt;
                expenseCount++;

                byCategory.merge(e.category, amt, Double::sum);
                String month = e.date.length() >= 7 ? e.date.substring(0, 7) : "Unknown";
                byMonthTotal.merge(month, amt, Double::sum);

                String gName = (e.groupId == null || e.groupId.isBlank())
                        ? "Direct Friends"
                        : (groups.containsKey(e.groupId) ? groups.get(e.groupId).name : "Other");
                byGroup.merge(gName, amt, Double::sum);

                for (ExpenseShare s : e.shares) {
                    double paid = CurrencyService.convert(s.paidShare, e.currencyCode, targetCurrency);
                    double owed = CurrencyService.convert(s.owedShare, e.currencyCode, targetCurrency);
                    if (paid > 0) paidByMember.merge(s.userId, paid, Double::sum);
                    if (s.userId.equals(userId)) {
                        myTotalShare += owed;
                        byMonthMyShare.merge(month, owed, Double::sum);
                    }
                }
            }

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("currencyCode", targetCurrency);
            out.put("grandTotal", SplitCalculator.round2(grandTotal));
            out.put("myTotalShare", SplitCalculator.round2(myTotalShare));
            out.put("expenseCount", expenseCount);
            out.put("byCategory", roundMap(byCategory));
            out.put("byMonthTotal", roundMap(byMonthTotal));
            out.put("byMonthMyShare", roundMap(byMonthMyShare));
            out.put("byGroup", roundMap(byGroup));
            out.put("paidByMember", roundMap(paidByMember));
            return out;
        } finally {
            lock.readLock().unlock();
        }
    }

    public String exportCsv(String groupIdFilter) {
        lock.readLock().lock();
        try {
            StringBuilder sb = new StringBuilder();
            sb.append("Date,Description,Category,Group,Currency,Cost,SplitType,PaidBy,Notes\n");
            List<Expense> sorted = new ArrayList<>(expenses.values());
            sorted.sort((a, b) -> b.date.compareTo(a.date));
            for (Expense e : sorted) {
                if (e.deleted) continue;
                if (groupIdFilter != null && !groupIdFilter.isBlank() && !Objects.equals(e.groupId, groupIdFilter)) continue;
                String gName = (e.groupId == null || e.groupId.isBlank()) ? "Direct" :
                        (groups.containsKey(e.groupId) ? groups.get(e.groupId).name : e.groupId);
                List<String> payers = new ArrayList<>();
                for (ExpenseShare s : e.shares) {
                    if (s.paidShare > 0 && users.containsKey(s.userId)) {
                        payers.add(users.get(s.userId).name + " (" + s.paidShare + ")");
                    }
                }
                sb.append(csv(e.date)).append(',')
                  .append(csv(e.description)).append(',')
                  .append(csv(e.category)).append(',')
                  .append(csv(gName)).append(',')
                  .append(csv(e.currencyCode)).append(',')
                  .append(e.cost).append(',')
                  .append(csv(e.splitType)).append(',')
                  .append(csv(String.join("; ", payers))).append(',')
                  .append(csv(e.notes)).append('\n');
            }
            return sb.toString();
        } finally {
            lock.readLock().unlock();
        }
    }

    private static String csv(String s) {
        if (s == null) return "\"\"";
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    private static Map<String, Double> roundMap(Map<String, Double> in) {
        Map<String, Double> out = new LinkedHashMap<>();
        for (var e : in.entrySet()) out.put(e.getKey(), SplitCalculator.round2(e.getValue()));
        return out;
    }

    private static double parseDoubleOr(String s, double def) {
        if (s == null || s.isBlank()) return def;
        try { return Double.parseDouble(s.trim()); } catch (NumberFormatException e) { return def; }
    }

    private void saveInternal() {
        try {
            if (dbPath.getParent() != null) Files.createDirectories(dbPath.getParent());
            Map<String, Object> root = new LinkedHashMap<>();
            List<Map<String, Object>> uList = new ArrayList<>();
            for (User u : users.values()) uList.add(u.toMap(true));
            root.put("users", uList);

            Map<String, Object> fMap = new LinkedHashMap<>();
            for (var e : friendships.entrySet()) fMap.put(e.getKey(), new ArrayList<>(e.getValue()));
            root.put("friendships", fMap);

            List<Map<String, Object>> gList = new ArrayList<>();
            for (Group g : groups.values()) gList.add(g.toMap());
            root.put("groups", gList);

            List<Map<String, Object>> eList = new ArrayList<>();
            for (Expense e : expenses.values()) eList.add(e.toMap());
            root.put("expenses", eList);

            List<Map<String, Object>> dList = new ArrayList<>();
            for (DefaultSplit ds : defaultSplits.values()) dList.add(ds.toMap());
            root.put("defaultSplits", dList);

            List<Map<String, Object>> aList = new ArrayList<>();
            for (ActivityLog a : activities) aList.add(a.toMap());
            root.put("activities", aList);

            Path tmp = dbPath.resolveSibling(dbPath.getFileName() + ".tmp");
            Files.writeString(tmp, Json.stringifyPretty(root), StandardCharsets.UTF_8);
            Files.move(tmp, dbPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException ex) {
            try {
                Files.writeString(dbPath, Json.stringifyPretty(Map.of()), StandardCharsets.UTF_8);
            } catch (IOException ignored) {}
        }
    }

    private void loadFromJson(Map<String, Object> root) {
        users.clear();
        friendships.clear();
        groups.clear();
        expenses.clear();
        defaultSplits.clear();
        activities.clear();

        for (Object o : Json.asList(root.get("users"))) {
            Map<String, Object> m = Json.asMap(o);
            User u = new User();
            u.id = Json.str(m, "id", "");
            u.name = Json.str(m, "name", "");
            u.email = Json.str(m, "email", "");
            u.passwordHash = Json.str(m, "passwordHash", "");
            u.avatarColor = Json.str(m, "avatarColor", "#10b981");
            u.defaultCurrency = Json.str(m, "defaultCurrency", "USD");
            u.language = Json.str(m, "language", "en");
            u.theme = Json.str(m, "theme", "dark");
            u.proEnabled = Json.bool(m, "proEnabled", true);
            users.put(u.id, u);
        }
        Map<String, Object> fMap = Json.asMap(root.get("friendships"));
        for (var entry : fMap.entrySet()) {
            Set<String> set = new LinkedHashSet<>();
            for (Object id : Json.asList(entry.getValue())) set.add(String.valueOf(id));
            friendships.put(entry.getKey(), set);
        }
        for (Object o : Json.asList(root.get("groups"))) {
            Map<String, Object> m = Json.asMap(o);
            Group g = new Group();
            g.id = Json.str(m, "id", "");
            g.name = Json.str(m, "name", "");
            g.type = Json.str(m, "type", "trip");
            g.simplifyDebts = Json.bool(m, "simplifyDebts", true);
            g.defaultCurrency = Json.str(m, "defaultCurrency", "USD");
            g.deleted = Json.bool(m, "deleted", false);
            g.createdAt = Json.str(m, "createdAt", "");
            for (Object id : Json.asList(m.get("memberIds"))) g.memberIds.add(String.valueOf(id));
            groups.put(g.id, g);
        }
        for (Object o : Json.asList(root.get("expenses"))) {
            Map<String, Object> m = Json.asMap(o);
            Expense e = new Expense();
            e.id = Json.str(m, "id", "");
            e.groupId = Json.str(m, "groupId", "");
            e.description = Json.str(m, "description", "");
            e.cost = Json.dbl(m, "cost", 0.0);
            e.currencyCode = Json.str(m, "currencyCode", "USD");
            e.category = Json.str(m, "category", "general");
            e.date = Json.str(m, "date", "");
            e.splitType = Json.str(m, "splitType", "equal");
            e.isPayment = Json.bool(m, "isPayment", false);
            e.paymentMethod = Json.str(m, "paymentMethod", "");
            e.paymentReference = Json.str(m, "paymentReference", "");
            e.repeatInterval = Json.str(m, "repeatInterval", "none");
            e.nextRepeatDate = Json.str(m, "nextRepeatDate", "");
            e.notes = Json.str(m, "notes", "");
            e.receiptText = Json.str(m, "receiptText", "");
            e.receiptImageData = Json.str(m, "receiptImageData", "");
            e.taxAmount = Json.dbl(m, "taxAmount", 0.0);
            e.tipAmount = Json.dbl(m, "tipAmount", 0.0);
            e.deleted = Json.bool(m, "deleted", false);
            e.createdBy = Json.str(m, "createdBy", "");
            e.createdAt = Json.str(m, "createdAt", "");
            e.updatedAt = Json.str(m, "updatedAt", "");
            for (Object so : Json.asList(m.get("shares"))) {
                Map<String, Object> sm = Json.asMap(so);
                ExpenseShare s = new ExpenseShare();
                s.userId = Json.str(sm, "userId", "");
                s.paidShare = Json.dbl(sm, "paidShare", 0.0);
                s.owedShare = Json.dbl(sm, "owedShare", 0.0);
                s.inputWeight = Json.dbl(sm, "inputWeight", 0.0);
                e.shares.add(s);
            }
            for (Object io : Json.asList(m.get("items"))) {
                Map<String, Object> im = Json.asMap(io);
                ExpenseItem it = new ExpenseItem();
                it.id = Json.str(im, "id", "");
                it.name = Json.str(im, "name", "");
                it.price = Json.dbl(im, "price", 0.0);
                it.quantity = (int) Json.lng(im, "quantity", 1);
                for (Object uid : Json.asList(im.get("assignedUserIds"))) it.assignedUserIds.add(String.valueOf(uid));
                e.items.add(it);
            }
            for (Object co : Json.asList(m.get("comments"))) {
                Map<String, Object> cm = Json.asMap(co);
                Comment c = new Comment();
                c.id = Json.str(cm, "id", "");
                c.userId = Json.str(cm, "userId", "");
                c.content = Json.str(cm, "content", "");
                c.createdAt = Json.str(cm, "createdAt", "");
                e.comments.add(c);
            }
            expenses.put(e.id, e);
        }
        for (Object o : Json.asList(root.get("defaultSplits"))) {
            Map<String, Object> m = Json.asMap(o);
            DefaultSplit ds = new DefaultSplit();
            ds.id = Json.str(m, "id", "");
            ds.targetType = Json.str(m, "targetType", "group");
            ds.targetId = Json.str(m, "targetId", "");
            ds.name = Json.str(m, "name", "");
            ds.splitType = Json.str(m, "splitType", "equal");
            for (var entry : Json.asMap(m.get("weights")).entrySet()) {
                if (entry.getValue() instanceof Number n) ds.weights.put(entry.getKey(), n.doubleValue());
            }
            defaultSplits.put(ds.id, ds);
        }
        for (Object o : Json.asList(root.get("activities"))) {
            Map<String, Object> m = Json.asMap(o);
            ActivityLog a = new ActivityLog();
            a.id = Json.str(m, "id", "");
            a.actorId = Json.str(m, "actorId", "");
            a.action = Json.str(m, "action", "");
            a.targetId = Json.str(m, "targetId", "");
            a.summary = Json.str(m, "summary", "");
            a.createdAt = Json.str(m, "createdAt", "");
            activities.add(a);
        }
    }
}
