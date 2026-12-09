/**
 * SplitBro Static Browser Engine for GitHub Pages deployment.
 * Mirrors the Java 21 backend (CurrencyService, SplitCalculator, ReceiptParserService, DataStore)
 * so every Splitwise + Pro feature runs 100% client-side when no Java server is attached.
 */
window.SplitStaticEngine = (() => {
  const DB_KEY = "splitbro_ghpages_db_v2";

  const CURRENCIES_RAW = [
    ["USD","$","US Dollar",1.00],["EUR","€","Euro",0.92],["GBP","£","British Pound",0.79],["INR","₹","Indian Rupee",84.15],
    ["CAD","CA$","Canadian Dollar",1.39],["AUD","A$","Australian Dollar",1.52],["JPY","¥","Japanese Yen",153.40],["CNY","¥","Chinese Yuan",7.18],
    ["CHF","CHF","Swiss Franc",0.88],["SGD","S$","Singapore Dollar",1.33],["AED","د.إ","UAE Dirham",3.67],["SAR","﷼","Saudi Riyal",3.75],
    ["MXN","MX$","Mexican Peso",20.10],["BRL","R$","Brazilian Real",5.78],["KRW","₩","South Korean Won",1395],["HKD","HK$","Hong Kong Dollar",7.77],
    ["NZD","NZ$","New Zealand Dollar",1.67],["SEK","kr","Swedish Krona",10.75],["NOK","kr","Norwegian Krone",10.95],["DKK","kr","Danish Krone",6.87],
    ["PLN","zł","Polish Zloty",4.02],["CZK","Kč","Czech Koruna",23.35],["HUF","Ft","Hungarian Forint",376],["RON","lei","Romanian Leu",4.58],
    ["BGN","лв","Bulgarian Lev",1.80],["TRY","₺","Turkish Lira",34.45],["ZAR","R","South African Rand",17.90],["THB","฿","Thai Baht",34.10],
    ["IDR","Rp","Indonesian Rupiah",15850],["MYR","RM","Malaysian Ringgit",4.42],["PHP","₱","Philippine Peso",58.60],["VND","₫","Vietnamese Dong",25350],
    ["TWD","NT$","New Taiwan Dollar",32.30],["ILS","₪","Israeli New Shekel",3.74],["EGP","E£","Egyptian Pound",49.20],["NGN","₦","Nigerian Naira",1665],
    ["KES","KSh","Kenyan Shilling",129],["GHS","₵","Ghanaian Cedi",16.10],["MAD","MAD","Moroccan Dirham",9.95],["ARS","ARS$","Argentine Peso",998],
    ["CLP","CLP$","Chilean Peso",965],["COP","COL$","Colombian Peso",4410],["PEN","S/","Peruvian Sol",3.78],["UYU","$U","Uruguayan Peso",42.10],
    ["CRC","₡","Costa Rican Colon",511],["DOP","RD$","Dominican Peso",60.20],["GTQ","Q","Guatemalan Quetzal",7.72],["HNL","L","Honduran Lempira",25.10],
    ["NIO","C$","Nicaraguan Cordoba",36.80],["PAB","B/.","Panamanian Balboa",1.00],["PYG","₲","Paraguayan Guarani",7810],["BOB","Bs.","Bolivian Boliviano",6.91],
    ["JMD","J$","Jamaican Dollar",158],["TTD","TT$","Trinidad & Tobago Dollar",6.78],["BBD","Bds$","Barbadian Dollar",2.00],["BSD","B$","Bahamian Dollar",1.00],
    ["ISK","kr","Icelandic Krona",137.5],["RUB","₽","Russian Ruble",98],["UAH","₴","Ukrainian Hryvnia",41.30],["GEL","₾","Georgian Lari",2.73],
    ["AMD","֏","Armenian Dram",387],["AZN","₼","Azerbaijani Manat",1.70],["KZT","₸","Kazakhstani Tenge",493],["UZS","so'm","Uzbekistani Som",12800],
    ["PKR","₨","Pakistani Rupee",277.8],["BDT","৳","Bangladeshi Taka",119.5],["LKR","Rs","Sri Lankan Rupee",293],["NPR","रू","Nepalese Rupee",134.6],
    ["MMK","K","Myanmar Kyat",2100],["KHR","៛","Cambodian Riel",4065],["LAK","₭","Lao Kip",21900],["MNT","₮","Mongolian Tugrik",3400],
    ["KWD","KD","Kuwaiti Dinar",0.307],["QAR","QR","Qatari Riyal",3.64],["OMR","OMR","Omani Rial",0.385],["BHD","BD","Bahraini Dinar",0.376],
    ["JOD","JD","Jordanian Dinar",0.709],["LBP","L£","Lebanese Pound",89500],["IQD","IQD","Iraqi Dinar",1310],["IRR","﷼","Iranian Rial",42000],
    ["TND","DT","Tunisian Dinar",3.12],["DZD","DA","Algerian Dinar",133.5],["ETB","Br","Ethiopian Birr",121],["TZS","TSh","Tanzanian Shilling",2680],
    ["UGX","USh","Ugandan Shilling",3670],["RWF","FRw","Rwandan Franc",1365],["ZMW","ZK","Zambian Kwacha",26.8],["BWP","P","Botswana Pula",13.4],
    ["MUR","₨","Mauritian Rupee",46.2],["NAD","N$","Namibian Dollar",17.9],["XOF","CFA","West African CFA Franc",603],["XAF","FCFA","Central African CFA Franc",603],
    ["XPF","₣","CFP Franc",109.7],["FJD","FJ$","Fijian Dollar",2.25],["PGK","K","Papua New Guinean Kina",3.96],["ALL","L","Albanian Lek",91.5],
    ["RSD","дин","Serbian Dinar",107.8],["MKD","ден","Macedonian Denar",56.6],["BAM","KM","Bosnia Convertible Mark",1.80],["MDL","L","Moldovan Leu",18.0],
    ["BYN","Br","Belarusian Ruble",3.28],["BND","B$","Brunei Dollar",1.33],["MOP","MOP$","Macanese Pataca",8.00],["MVR","Rf","Maldivian Rufiyaa",15.4],
    ["BTN","Nu.","Bhutanese Ngultrum",84.15]
  ];

  const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const toCents = (n) => Math.round(Number(n || 0) * 100);
  const fromCents = (c) => round2(c / 100);
  const uid = (prefix) => prefix + "_" + Math.random().toString(36).slice(2, 10);
  const isoDaysAgo = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
  };

  function buildSeedDb() {
    const d1 = isoDaysAgo(2);
    const d2 = isoDaysAgo(10);
    const rates = {};
    CURRENCIES_RAW.forEach(([c, , , r]) => { rates[c] = r; });

    const exp1Items = [
      { id: "it_1", name: "Truffle Ramen", price: 18.50, quantity: 2, assignedUserIds: ["u_alex", "u_maya"] },
      { id: "it_2", name: "Matcha Tiramisu", price: 14.00, quantity: 1, assignedUserIds: ["u_alex"] }
    ];
    const exp1Shares = computeItemizedSplits(exp1Items, 4.59, 9.18, { u_maya: 64.77 }, ["u_alex", "u_maya"]);
    const exp2Shares = computeStandardSplits(240.0, "percent", [
      { userId: "u_alex", paid: 240.0, weight: 60.0 },
      { userId: "u_maya", paid: 0.0, weight: 40.0 }
    ]);

    return {
      rates,
      sessions: {},
      users: [
        { id: "u_alex", name: "Alex Rivera", email: "alex@splitbro.app", pass: "demo1234", avatarColor: "#10b981", defaultCurrency: "USD", language: "en", theme: "dark", proEnabled: true },
        { id: "u_maya", name: "Maya Chen", email: "maya@splitbro.app", pass: "demo1234", avatarColor: "#6366f1", defaultCurrency: "USD", language: "en", theme: "dark", proEnabled: true }
      ],
      friendships: { u_alex: ["u_maya"], u_maya: ["u_alex"] },
      groups: [
        { id: "g_demo", name: "Apartment & Trips", type: "home", simplifyDebts: true, defaultCurrency: "USD", memberIds: ["u_alex", "u_maya"], deleted: false, createdAt: isoDaysAgo(30) }
      ],
      defaultSplits: [
        { id: "ds_1", targetType: "group", targetId: "g_demo", name: "60 / 40 Default Ratio", splitType: "percent", weights: { u_alex: 60, u_maya: 40 } }
      ],
      expenses: [
        {
          id: "exp_demo_1", groupId: "g_demo", description: "Izakaya Neon Dinner", cost: 64.77, currencyCode: "USD",
          category: "food", date: d1, splitType: "itemized", isPayment: false, paymentMethod: "", paymentReference: "",
          repeatInterval: "none", nextRepeatDate: "", notes: "",
          receiptText: `IZAKAYA NEON\n${d1}\n2x Truffle Ramen 37.00\nMatcha Tiramisu 14.00\nTax 4.59\nTip 9.18\nTotal 64.77`,
          receiptImageData: "", taxAmount: 4.59, tipAmount: 9.18, deleted: false, createdBy: "u_maya",
          createdAt: d1 + "T19:30:00Z", updatedAt: d1 + "T19:30:00Z",
          shares: exp1Shares, items: exp1Items,
          comments: [{ id: "c_1", userId: "u_maya", content: "Added the itemized dinner receipt!", createdAt: new Date().toISOString() }]
        },
        {
          id: "exp_demo_2", groupId: "g_demo", description: "Boutique Hotel Stay", cost: 240.0, currencyCode: "EUR",
          category: "travel", date: d2, splitType: "percent", isPayment: false, paymentMethod: "", paymentReference: "",
          repeatInterval: "none", nextRepeatDate: "", notes: "Paid at check-in (60/40 split)",
          receiptText: "", receiptImageData: "", taxAmount: 0, tipAmount: 0, deleted: false, createdBy: "u_alex",
          createdAt: d2 + "T12:00:00Z", updatedAt: d2 + "T12:00:00Z",
          shares: exp2Shares, items: [], comments: []
        }
      ],
      activities: [
        { id: "act_1", actorId: "u_maya", action: "expense_created", targetId: "exp_demo_1", summary: "Added itemized expense Izakaya Neon Dinner ($64.77)", createdAt: new Date().toISOString() },
        { id: "act_2", actorId: "u_alex", action: "expense_created", targetId: "exp_demo_2", summary: "Added Boutique Hotel Stay (€240.00)", createdAt: new Date().toISOString() }
      ]
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const seeded = buildSeedDb();
    saveDb(seeded);
    return seeded;
  }

  function saveDb(db) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function convertAmount(db, amount, fromCode, toCode) {
    const from = (fromCode || "USD").toUpperCase();
    const to = (toCode || "USD").toUpperCase();
    if (from === to) return round2(amount);
    const fr = db.rates[from] || 1;
    const tr = db.rates[to] || 1;
    return round2((Number(amount || 0) / fr) * tr);
  }

  function distributeRemainder(cents, raw, rem) {
    if (rem <= 0) return;
    const order = cents.map((_, i) => i).sort((a, b) => (raw[b] - cents[b]) - (raw[a] - cents[a]));
    for (let k = 0; k < rem && k < order.length; k++) cents[order[k]] += 1;
  }

  function computeStandardSplits(totalCost, splitType, participants) {
    const totalCents = toCents(totalCost);
    const n = participants.length;
    if (!n) throw new Error("At least one participant is required");
    const owedCents = new Array(n).fill(0);
    const mode = (splitType || "equal").toLowerCase();

    if (mode === "equal") {
      const base = Math.floor(totalCents / n), rem = totalCents % n;
      for (let i = 0; i < n; i++) owedCents[i] = base + (i < rem ? 1 : 0);
    } else if (mode === "exact") {
      let sum = 0;
      for (let i = 0; i < n; i++) { owedCents[i] = toCents(participants[i].weight); sum += owedCents[i]; }
      if (Math.abs(sum - totalCents) > 1) throw new Error("Exact amounts must equal total cost");
      if (sum !== totalCents) owedCents[0] += (totalCents - sum);
    } else if (mode === "percent") {
      const pctSum = participants.reduce((a, p) => a + Number(p.weight || 0), 0);
      if (Math.abs(pctSum - 100) > 0.05) throw new Error("Percentages must sum to 100%");
      const raw = [];
      let assigned = 0;
      for (let i = 0; i < n; i++) {
        raw[i] = (totalCents * Number(participants[i].weight || 0)) / 100;
        owedCents[i] = Math.floor(raw[i]);
        assigned += owedCents[i];
      }
      distributeRemainder(owedCents, raw, totalCents - assigned);
    } else if (mode === "shares") {
      const shSum = participants.reduce((a, p) => a + Number(p.weight || 0), 0);
      if (shSum <= 0) throw new Error("Total shares must be > 0");
      const raw = [];
      let assigned = 0;
      for (let i = 0; i < n; i++) {
        raw[i] = (totalCents * Number(participants[i].weight || 0)) / shSum;
        owedCents[i] = Math.floor(raw[i]);
        assigned += owedCents[i];
      }
      distributeRemainder(owedCents, raw, totalCents - assigned);
    } else if (mode === "adjustment") {
      const adj = participants.map(p => toCents(p.weight));
      const remTotal = totalCents - adj.reduce((a, b) => a + b, 0);
      if (remTotal < 0) throw new Error("Adjustments exceed total");
      const base = Math.floor(remTotal / n), rem = remTotal % n;
      for (let i = 0; i < n; i++) owedCents[i] = adj[i] + base + (i < rem ? 1 : 0);
    }

    return participants.map((p, i) => ({
      userId: p.userId,
      paidShare: round2(p.paid),
      owedShare: fromCents(owedCents[i]),
      inputWeight: round2(p.weight)
    }));
  }

  function computeItemizedSplits(items, taxAmount, tipAmount, paidBy, participants) {
    const sub = {};
    participants.forEach(u => sub[u] = 0);
    let itemsCents = 0;
    items.forEach(it => {
      const line = toCents(Number(it.price || 0) * Math.max(1, Number(it.quantity || 1)));
      itemsCents += line;
      const assignees = it.assignedUserIds?.length ? it.assignedUserIds : participants;
      assignees.forEach(u => { if (sub[u] == null) sub[u] = 0; });
      const per = Math.floor(line / assignees.length), rem = line % assignees.length;
      assignees.forEach((u, i) => { sub[u] += per + (i < rem ? 1 : 0); });
    });
    const extras = toCents(taxAmount) + toCents(tipAmount);
    const users = Object.keys(sub);
    const owedCents = new Array(users.length).fill(0);
    const raw = [];
    let assigned = 0;
    users.forEach((u, i) => {
      const ex = itemsCents > 0 ? (extras * sub[u]) / itemsCents : extras / users.length;
      raw[i] = ex;
      owedCents[i] = sub[u] + Math.floor(ex);
      assigned += Math.floor(ex);
    });
    distributeRemainder(owedCents, raw, extras - assigned);
    return users.map((u, i) => ({
      userId: u,
      paidShare: round2((paidBy && paidBy[u]) || 0),
      owedShare: fromCents(owedCents[i]),
      inputWeight: fromCents(sub[u])
    }));
  }

  function simplifyFromNetCents(netMap, currencyCode) {
    const debtors = [], creditors = [];
    Object.entries(netMap).forEach(([u, c]) => {
      if (c < 0) debtors.push({ u, amt: -c });
      else if (c > 0) creditors.push({ u, amt: c });
    });
    debtors.sort((a, b) => b.amt - a.amt);
    creditors.sort((a, b) => b.amt - a.amt);
    const edges = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const s = Math.min(debtors[i].amt, creditors[j].amt);
      if (s > 0) edges.push({ fromUserId: debtors[i].u, toUserId: creditors[j].u, amount: fromCents(s), currencyCode });
      debtors[i].amt -= s;
      creditors[j].amt -= s;
      if (debtors[i].amt === 0) i++;
      if (creditors[j].amt === 0) j++;
    }
    return edges;
  }

  function computeNetBalances(db, groupFilter, targetCur) {
    const net = {};
    db.expenses.forEach(e => {
      if (e.deleted) return;
      if (groupFilter !== null && (e.groupId || "") !== groupFilter) return;
      e.shares.forEach(s => {
        const p = convertAmount(db, s.paidShare, e.currencyCode, targetCur);
        const o = convertAmount(db, s.owedShare, e.currencyCode, targetCur);
        net[s.userId] = (net[s.userId] || 0) + (toCents(p) - toCents(o));
      });
    });
    const out = {};
    Object.entries(net).forEach(([k, v]) => out[k] = fromCents(v));
    return out;
  }

  function simplifyDebts(db, groupFilter, targetCur) {
    const net = computeNetBalances(db, groupFilter, targetCur);
    const cents = {};
    Object.entries(net).forEach(([k, v]) => { const c = toCents(v); if (c !== 0) cents[k] = c; });
    return simplifyFromNetCents(cents, targetCur);
  }

  function computePairwiseDebts(db, groupFilter, targetCur) {
    const pair = {};
    db.expenses.forEach(e => {
      if (e.deleted) return;
      if (groupFilter !== null && (e.groupId || "") !== groupFilter) return;
      const expNet = {};
      e.shares.forEach(s => {
        const p = convertAmount(db, s.paidShare, e.currencyCode, targetCur);
        const o = convertAmount(db, s.owedShare, e.currencyCode, targetCur);
        expNet[s.userId] = (expNet[s.userId] || 0) + (toCents(p) - toCents(o));
      });
      simplifyFromNetCents(expNet, targetCur).forEach(edge => {
        const amt = toCents(edge.amount);
        if (edge.fromUserId < edge.toUserId) pair[edge.fromUserId + "->" + edge.toUserId] = (pair[edge.fromUserId + "->" + edge.toUserId] || 0) + amt;
        else pair[edge.toUserId + "->" + edge.fromUserId] = (pair[edge.toUserId + "->" + edge.fromUserId] || 0) - amt;
      });
    });
    return Object.entries(pair).filter(([, v]) => Math.abs(v) >= 1).map(([k, v]) => {
      const [a, b] = k.split("->");
      return v > 0
        ? { fromUserId: a, toUserId: b, amount: fromCents(v), currencyCode: targetCur }
        : { fromUserId: b, toUserId: a, amount: fromCents(-v), currencyCode: targetCur };
    });
  }

  function nextRepeatDate(dateStr, interval) {
    if (!interval || interval === "none") return "";
    const d = new Date(dateStr + "T00:00:00Z");
    if (interval === "weekly") d.setUTCDate(d.getUTCDate() + 7);
    else if (interval === "biweekly") d.setUTCDate(d.getUTCDate() + 14);
    else if (interval === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
    else if (interval === "yearly") d.setUTCFullYear(d.getUTCFullYear() + 1);
    else return "";
    return d.toISOString().slice(0, 10);
  }

  function parseReceipt(rawText, fallbackCur) {
    let currency = fallbackCur || "USD";
    if (rawText.includes("€")) currency = "EUR";
    else if (rawText.includes("£")) currency = "GBP";
    else if (rawText.includes("₹")) currency = "INR";
    else if (rawText.includes("¥")) currency = "JPY";

    let merchant = "Scanned Receipt", date = new Date().toISOString().slice(0, 10), tax = 0, tip = 0, declaredTotal = 0;
    let merchantSet = false, seq = 1;
    const items = [];
    const priceRe = /^(?:(\d+)\s*[xX]\s+)?(.+?)\s+(?:([$€£₹¥])\s*)?(\d+(?:[.,]\d{1,2})?)\s*$/;
    const dateRe = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/;

    rawText.split(/\r?\n/).forEach(raw => {
      const line = raw.trim();
      if (!line) return;
      const dm = line.match(dateRe);
      if (dm && /^\d{4}-\d{2}-\d{2}$/.test(dm[1])) date = dm[1];
      if (!merchantSet && !/\d+[.,]\d{2}/.test(line) && line.length >= 3) {
        merchant = line; merchantSet = true; return;
      }
      const pm = line.match(priceRe);
      if (pm) {
        const qty = pm[1] ? Number(pm[1]) : 1;
        const label = pm[2].trim();
        const amt = Number(pm[4].replace(",", "."));
        const low = label.toLowerCase();
        if (low.includes("subtotal") || low.includes("sub total")) return;
        if (low.includes("tax") || low.includes("gst") || low.includes("vat")) tax += amt;
        else if (low.includes("tip") || low.includes("gratuity") || low.includes("service charge")) tip += amt;
        else if (low === "total" || low.includes("grand total") || low.includes("amount due")) declaredTotal = amt;
        else items.push({ id: "scan_" + (seq++), name: label, quantity: qty, price: qty > 1 ? round2(amt / qty) : amt });
      }
    });
    const subtotal = round2(items.reduce((a, it) => a + it.price * it.quantity, 0));
    const total = declaredTotal > 0 ? round2(declaredTotal) : round2(subtotal + tax + tip);
    return { merchant, date, currencyCode: currency, items, tax: round2(tax), tip: round2(tip), subtotal, total };
  }

  function sanitizeUser(u) {
    const copy = Object.assign({}, u);
    delete copy.pass;
    return copy;
  }

  function authUser(db, token) {
    if (token && db.sessions[token]) {
      const u = db.users.find(x => x.id === db.sessions[token]);
      if (u) return u;
    }
    return db.users[0];
  }

  function logAct(db, actorId, action, targetId, summary) {
    db.activities.unshift({ id: uid("act"), actorId, action, targetId, summary, createdAt: new Date().toISOString() });
    if (db.activities.length > 200) db.activities.length = 200;
  }

  function buildBootstrap(db, currentUser) {
    const cur = currentUser.defaultCurrency;
    const friendIds = db.friendships[currentUser.id] || [];
    const groups = db.groups.map(g => Object.assign({}, g, {
      debts: g.simplifyDebts ? simplifyDebts(db, g.id, cur) : computePairwiseDebts(db, g.id, cur),
      netBalances: computeNetBalances(db, g.id, cur)
    }));
    const netAll = computeNetBalances(db, null, cur);
    const pairwise = computePairwiseDebts(db, null, cur);
    let youOwe = 0, youAreOwed = 0;
    const friendBalances = friendIds.map(fid => {
      let bal = 0;
      pairwise.forEach(e => {
        if (e.fromUserId === fid && e.toUserId === currentUser.id) bal += e.amount;
        else if (e.fromUserId === currentUser.id && e.toUserId === fid) bal -= e.amount;
      });
      bal = round2(bal);
      if (bal > 0) youAreOwed += bal; else if (bal < 0) youOwe += -bal;
      return { friendId: fid, balance: bal, currencyCode: cur };
    });
    return {
      currentUser: sanitizeUser(currentUser),
      users: db.users.map(sanitizeUser),
      friendIds,
      groups,
      expenses: [...db.expenses].sort((a, b) => b.date.localeCompare(a.date)),
      defaultSplits: db.defaultSplits,
      activities: db.activities,
      summary: {
        currencyCode: cur,
        totalBalance: round2(netAll[currentUser.id] || 0),
        youOwe: round2(youOwe),
        youAreOwed: round2(youAreOwed),
        friendBalances,
        simplifiedDebts: simplifyDebts(db, null, cur)
      },
      currencies: CURRENCIES_RAW.map(([code, symbol, name]) => ({ code, symbol, name, rateFromUsd: db.rates[code] }))
    };
  }

  function saveExpenseRecord(db, user, body, existingId) {
    const isNew = !existingId;
    const e = isNew ? { id: uid("exp"), createdBy: user.id, createdAt: new Date().toISOString(), comments: [] } : db.expenses.find(x => x.id === existingId);
    if (!e) throw new Error("Expense not found");
    if (!String(body.description || "").trim()) throw new Error("Description is required");
    Object.assign(e, {
      groupId: body.groupId || "",
      description: String(body.description).trim(),
      currencyCode: (body.currencyCode || "USD").toUpperCase(),
      category: body.category || "general",
      date: body.date || new Date().toISOString().slice(0, 10),
      splitType: (body.splitType || "equal").toLowerCase(),
      isPayment: !!body.isPayment,
      paymentMethod: body.paymentMethod || "",
      paymentReference: body.paymentReference || "",
      repeatInterval: body.repeatInterval || "none",
      nextRepeatDate: nextRepeatDate(body.date || new Date().toISOString().slice(0, 10), body.repeatInterval),
      notes: body.notes || "",
      receiptText: body.receiptText || "",
      receiptImageData: body.receiptImageData || "",
      taxAmount: Number(body.taxAmount || 0),
      tipAmount: Number(body.tipAmount || 0),
      deleted: !!e.deleted,
      updatedAt: new Date().toISOString()
    });
    if (e.splitType === "itemized") {
      e.items = body.items || [];
      const paidBy = {}, participants = [];
      (body.shares || []).forEach(s => { participants.push(s.userId); paidBy[s.userId] = Number(s.paidShare || 0); });
      e.shares = computeItemizedSplits(e.items, e.taxAmount, e.tipAmount, paidBy, participants);
      e.cost = round2(e.shares.reduce((a, s) => a + s.owedShare, 0));
    } else {
      e.items = [];
      e.cost = round2(Number(body.cost || 0));
      e.shares = computeStandardSplits(e.cost, e.splitType, (body.shares || []).map(s => ({ userId: s.userId, paid: s.paidShare, weight: s.inputWeight })));
    }
    if (isNew) db.expenses.push(e);
    logAct(db, user.id, e.isPayment ? "payment_recorded" : (isNew ? "expense_created" : "expense_updated"), e.id, `${isNew ? "Added" : "Updated"} ${e.description}`);
    saveDb(db);
    return e;
  }

  async function request(pathWithQuery, opts = {}) {
    const [path, rawQs] = pathWithQuery.split("?");
    const qs = new URLSearchParams(rawQs || "");
    const method = (opts.method || "GET").toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : {};
    const token = (opts.headers && opts.headers["X-Auth-Token"]) || "";
    const db = loadDb();
    const user = authUser(db, token);

    if (path === "/api/health") return { ok: true, pro: true, engine: "GitHub Pages Static" };
    if (path === "/api/bootstrap") return buildBootstrap(db, user);
    if (path === "/api/auth/login") {
      const u = db.users.find(x => x.email.toLowerCase() === String(body.email || "").trim().toLowerCase() && x.pass === body.password);
      if (!u) throw new Error("Invalid email or password");
      const tok = uid("tok"); db.sessions[tok] = u.id; saveDb(db);
      return { token: tok, user: sanitizeUser(u) };
    }
    if (path === "/api/auth/switch") {
      const u = db.users.find(x => x.id === body.userId);
      if (!u) throw new Error("User not found");
      const tok = uid("tok"); db.sessions[tok] = u.id; saveDb(db);
      return { token: tok, user: sanitizeUser(u) };
    }
    if (path === "/api/auth/signup") {
      if (!body.name || !body.email || String(body.password || "").length < 4) throw new Error("Name, email & password (4+ chars) required");
      const u = { id: uid("u"), name: body.name.trim(), email: body.email.trim().toLowerCase(), pass: body.password, avatarColor: "#06b6d4", defaultCurrency: body.defaultCurrency || "USD", language: "en", theme: "dark", proEnabled: true };
      db.users.push(u); db.friendships[u.id] = [];
      const tok = uid("tok"); db.sessions[tok] = u.id; saveDb(db);
      return { token: tok, user: sanitizeUser(u) };
    }
    if (path === "/api/settings") {
      Object.assign(user, { name: body.name || user.name, defaultCurrency: body.defaultCurrency || user.defaultCurrency, language: body.language || user.language, theme: body.theme || user.theme });
      saveDb(db); return { user: sanitizeUser(user) };
    }
    if (path === "/api/friends" && method === "POST") {
      const email = String(body.email || "").trim().toLowerCase() || (body.name.toLowerCase().replace(/[^a-z0-9]/g, "") + "@friend.local");
      let f = db.users.find(u => u.email.toLowerCase() === email);
      if (!f) {
        f = { id: uid("u"), name: body.name.trim(), email, pass: "demo1234", avatarColor: "#f59e0b", defaultCurrency: user.defaultCurrency, language: "en", theme: "dark", proEnabled: true };
        db.users.push(f); db.friendships[f.id] = [];
      }
      db.friendships[user.id] = Array.from(new Set([...(db.friendships[user.id] || []), f.id]));
      db.friendships[f.id] = Array.from(new Set([...(db.friendships[f.id] || []), user.id]));
      logAct(db, user.id, "friend_added", f.id, `Added ${f.name} as a friend`);
      saveDb(db); return { friend: sanitizeUser(f) };
    }
    if (path.startsWith("/api/friends/") && method === "DELETE") {
      const fid = path.slice("/api/friends/".length);
      db.friendships[user.id] = (db.friendships[user.id] || []).filter(x => x !== fid);
      saveDb(db); return { ok: true };
    }
    if (path === "/api/groups" && method === "POST") {
      const g = { id: uid("g"), name: body.name, type: body.type || "trip", simplifyDebts: body.simplifyDebts !== false, defaultCurrency: body.defaultCurrency || "USD", memberIds: Array.from(new Set([user.id, ...(body.memberIds || [])])), deleted: false, createdAt: isoDaysAgo(0) };
      db.groups.push(g); logAct(db, user.id, "group_created", g.id, `Created group ${g.name}`);
      saveDb(db); return { group: g };
    }
    if (path.startsWith("/api/groups/") && path.endsWith("/delete")) {
      const g = db.groups.find(x => x.id === path.slice(12, -7)); if (g) g.deleted = true; saveDb(db); return { group: g };
    }
    if (path.startsWith("/api/groups/") && path.endsWith("/restore")) {
      const g = db.groups.find(x => x.id === path.slice(12, -8)); if (g) g.deleted = false; saveDb(db); return { group: g };
    }
    if (path.startsWith("/api/groups/") && method === "PUT") {
      const g = db.groups.find(x => x.id === path.slice(12));
      if (g) Object.assign(g, { name: body.name, type: body.type, simplifyDebts: body.simplifyDebts, defaultCurrency: body.defaultCurrency, memberIds: Array.from(new Set([user.id, ...(body.memberIds || [])])) });
      saveDb(db); return { group: g };
    }
    if (path === "/api/expenses" && method === "POST") return { expense: saveExpenseRecord(db, user, body, null) };
    if (path === "/api/expenses/recurring/run") return { createdCount: 0 };
    if (path.startsWith("/api/expenses/")) {
      const rest = path.slice(14);
      if (rest.endsWith("/delete")) { const e = db.expenses.find(x => x.id === rest.slice(0, -7)); e.deleted = true; saveDb(db); return { expense: e }; }
      if (rest.endsWith("/restore")) { const e = db.expenses.find(x => x.id === rest.slice(0, -8)); e.deleted = false; saveDb(db); return { expense: e }; }
      if (rest.endsWith("/convert")) {
        const e = db.expenses.find(x => x.id === rest.slice(0, -8));
        const to = body.targetCurrency.toUpperCase(), from = e.currencyCode;
        e.cost = convertAmount(db, e.cost, from, to);
        e.taxAmount = convertAmount(db, e.taxAmount, from, to);
        e.tipAmount = convertAmount(db, e.tipAmount, from, to);
        e.shares.forEach(s => { s.paidShare = convertAmount(db, s.paidShare, from, to); s.owedShare = convertAmount(db, s.owedShare, from, to); });
        e.items.forEach(it => { it.price = convertAmount(db, it.price, from, to); });
        e.currencyCode = to; saveDb(db); return { expense: e };
      }
      if (rest.endsWith("/comments") && method === "POST") {
        const e = db.expenses.find(x => x.id === rest.slice(0, -9));
        const c = { id: uid("c"), userId: user.id, content: body.content.trim(), createdAt: new Date().toISOString() };
        e.comments.push(c); saveDb(db); return { comment: c };
      }
      if (rest.includes("/comments/") && method === "DELETE") {
        const [eid, cid] = rest.split("/comments/");
        const e = db.expenses.find(x => x.id === eid);
        e.comments = e.comments.filter(c => c.id !== cid); saveDb(db); return { ok: true };
      }
      if (method === "PUT") return { expense: saveExpenseRecord(db, user, body, rest) };
    }
    if (path === "/api/settle") {
      const amt = Number(body.amount || 0);
      return {
        expense: saveExpenseRecord(db, user, {
          groupId: body.groupId || "", description: `Settle up (${(body.paymentMethod || "cash").toUpperCase()})`,
          cost: amt, currencyCode: body.currencyCode || user.defaultCurrency, category: "payment",
          date: isoDaysAgo(0), splitType: "exact", isPayment: true, paymentMethod: body.paymentMethod,
          notes: body.notes || "",
          shares: [{ userId: body.fromUserId || user.id, paidShare: amt, inputWeight: 0 }, { userId: body.toUserId, paidShare: 0, inputWeight: amt }]
        }, null)
      };
    }
    if (path === "/api/receipts/scan") return parseReceipt(body.receiptText || "", body.currencyCode);
    if (path === "/api/defaults" && method === "POST") {
      db.defaultSplits = db.defaultSplits.filter(d => !(d.targetType === body.targetType && d.targetId === body.targetId));
      const ds = { id: uid("ds"), targetType: body.targetType, targetId: body.targetId, name: body.name || "Preset", splitType: body.splitType, weights: body.weights || {} };
      db.defaultSplits.push(ds); saveDb(db); return { defaultSplit: ds };
    }
    if (path.startsWith("/api/defaults/") && method === "DELETE") {
      db.defaultSplits = db.defaultSplits.filter(d => d.id !== path.slice(14)); saveDb(db); return { ok: true };
    }
    if (path === "/api/search") {
      const q = (qs.get("q") || "").toLowerCase(), gid = qs.get("groupId") || "", fid = qs.get("friendId") || "";
      const cat = qs.get("category") || "", st = qs.get("splitType") || "", cur = (qs.get("currency") || "").toUpperCase();
      const from = qs.get("from") || "", to = qs.get("to") || "";
      const min = qs.get("min") ? Number(qs.get("min")) : -1, max = qs.get("max") ? Number(qs.get("max")) : -1;
      const onlyRec = qs.get("onlyReceipts") === "true", incDel = qs.get("includeDeleted") === "true";
      const list = db.expenses.filter(e => {
        if (!incDel && e.deleted) return false;
        if (gid && e.groupId !== gid) return false;
        if (cat && e.category !== cat) return false;
        if (st && e.splitType !== st) return false;
        if (cur && e.currencyCode !== cur) return false;
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
        if (onlyRec && !e.receiptText && !e.items.length) return false;
        const conv = convertAmount(db, e.cost, e.currencyCode, user.defaultCurrency);
        if (min >= 0 && conv < min) return false;
        if (max >= 0 && conv > max) return false;
        if (fid && !e.shares.some(s => s.userId === fid)) return false;
        if (q) {
          const hay = [e.description, e.notes, e.receiptText, e.category, ...e.items.map(i => i.name), ...e.comments.map(c => c.content)].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) => b.date.localeCompare(a.date));
      return { expenses: list };
    }
    if (path === "/api/analytics") {
      const cur = qs.get("currency") || user.defaultCurrency, gid = qs.get("groupId") || "";
      const byCategory = {}, byMonthTotal = {}, byMonthMyShare = {}, byGroup = {}, paidByMember = {};
      let grandTotal = 0, myTotalShare = 0, expenseCount = 0;
      db.expenses.forEach(e => {
        if (e.deleted || e.isPayment) return;
        if (gid && e.groupId !== gid) return;
        const amt = convertAmount(db, e.cost, e.currencyCode, cur);
        grandTotal += amt; expenseCount++;
        byCategory[e.category] = round2((byCategory[e.category] || 0) + amt);
        const m = e.date.slice(0, 7);
        byMonthTotal[m] = round2((byMonthTotal[m] || 0) + amt);
        const gName = e.groupId ? (db.groups.find(g => g.id === e.groupId)?.name || "Other") : "Direct Friends";
        byGroup[gName] = round2((byGroup[gName] || 0) + amt);
        e.shares.forEach(s => {
          const p = convertAmount(db, s.paidShare, e.currencyCode, cur), o = convertAmount(db, s.owedShare, e.currencyCode, cur);
          if (p > 0) paidByMember[s.userId] = round2((paidByMember[s.userId] || 0) + p);
          if (s.userId === user.id) { myTotalShare += o; byMonthMyShare[m] = round2((byMonthMyShare[m] || 0) + o); }
        });
      });
      return { currencyCode: cur, grandTotal: round2(grandTotal), myTotalShare: round2(myTotalShare), expenseCount, byCategory, byMonthTotal, byMonthMyShare, byGroup, paidByMember };
    }
    if (path === "/api/currencies/rate") {
      db.rates[body.code.toUpperCase()] = Number(body.rateFromUsd); saveDb(db);
      return { ok: true };
    }
    if (path === "/api/export.csv") {
      const gid = qs.get("groupId") || "";
      const rows = ["Date,Description,Category,Currency,Cost,SplitType,Notes"];
      db.expenses.filter(e => !e.deleted && (!gid || e.groupId === gid)).forEach(e => {
        rows.push([e.date, `"${e.description.replace(/"/g, '""')}"`, e.category, e.currencyCode, e.cost, e.splitType, `"${(e.notes || "").replace(/"/g, '""')}"`].join(","));
      });
      return rows.join("\n");
    }
    if (path === "/api/sync") {
      return { applied: 0, bootstrap: buildBootstrap(db, user) };
    }
    return { ok: true };
  }

  return { request };
})();
