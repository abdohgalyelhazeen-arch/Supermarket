import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, increment, query, where, getDocsFromServer } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyD8GYaXKE0-ZjTv_-Ex23dJET0h_ShlcX0",
  authDomain: "supermarket-f6ad2.firebaseapp.com",
  projectId: "supermarket-f6ad2",
  appId: "1:753698375660:web:5245fe20d22e4ac090a2c9"
});
const auth = getAuth(app), db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const DOMAIN = "@abuqumair.com";
const $ = (id) => document.getElementById(id);
let products = {}, sales = [], returned = new Set(), cart = {}, isAdmin = false, camera = null, editing = null, lowOnly = false, lastSale = null, stopSales = null, debts = [], expenses = [], purchases = [], mine = [], myReturns = new Set(), closings = [];
const r = (n) => Math.round(n * 1000) / 1000;

const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const say = (text) => { $("msg").textContent = text; };
const fail = (e) => say("حصل خطأ: " + (e.code || e.message));
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = 1200;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {}
  navigator.vibrate?.(80);
}
function row(text, ...buttons) {
  const div = document.createElement("div"), span = document.createElement("span");
  div.className = "item";
  span.textContent = text;
  div.append(span);
  for (const [label, action] of buttons) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; b.onclick = action;
    div.append(b);
  }
  return div;
}

$("login").onsubmit = (e) => {
  e.preventDefault();
  const email = $("user").value.trim().toLowerCase() + DOMAIN;
  signInWithEmailAndPassword(auth, email, $("pass").value)
    .catch(() => { $("loginErr").textContent = "الاسم أو كلمة السر غلط، أو النت فاصل."; });
};
$("logout").onclick = () => signOut(auth).then(() => location.reload());

onAuthStateChanged(auth, async (user) => {
  if (user && navigator.onLine) {
    try {
      await user.reload();
      await user.getIdToken(true);
    } catch (e) {
      if (["auth/user-not-found", "auth/user-disabled", "auth/invalid-user-token", "auth/user-token-expired"].includes(e.code)) {
        await signOut(auth).catch(() => {});
        $("loginErr").textContent = "الحساب ده اتمسح، مش هتعرف تدخل بيه تاني.";
        return;
      }
    }
  }
  $("login").hidden = !!user;
  $("app").hidden = !user;
  if (!user) return;
  isAdmin = ["admin" + DOMAIN, "admin2" + DOMAIN].includes(user.email);
  document.body.classList.toggle("is-admin", isAdmin);
  $("who").textContent = user.email.split("@")[0];
  show("sell");

  onSnapshot(collection(db, "products"), (snap) => {
    products = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    renderProducts();
  }, fail);
  const me = user.email;
  onSnapshot(query(collection(db, "sales"), where("seller", "==", me), where("date", "==", today())), (snap) => {
    mine = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderClose();
  }, fail);
  onSnapshot(collection(db, "returns"), (snap) => {
    myReturns = new Set(snap.docs.map((d) => d.id));
    renderClose();
  }, fail);
  const reports = collection(db, "closings");
  onSnapshot(isAdmin ? reports : query(reports, where("by", "==", me)), (snap) => {
    closings = snap.docs.map((d) => d.data()).sort((a, b) => b.at - a.at);
    renderClose();
  }, fail);
  if (!isAdmin) return;
  for (const [name, set] of [["debts", (v) => { debts = v; renderDebts(); }], ["expenses", (v) => { expenses = v; renderMoney(); }], ["purchases", (v) => { purchases = v; renderMoney(); }]]) {
    onSnapshot(collection(db, name), (snap) => { set(snap.docs.map((d) => d.data()).sort((a, b) => b.at - a.at)); renderBills(); }, fail);
  }
  $("month").value = today().slice(0, 7);
  loadMonth();
  onSnapshot(collection(db, "returns"), (snap) => {
    returned = new Set(snap.docs.map((d) => d.id));
    renderBills();
  }, fail);
});

function loadMonth() {
  const m = $("month").value || today().slice(0, 7);
  stopSales?.();
  sales = [];
  renderBills();
  stopSales = onSnapshot(query(collection(db, "sales"), where("date", ">=", m + "-01"), where("date", "<=", m + "-31")), (snap) => {
    sales = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
    renderBills();
  }, fail);
}
$("month").onchange = loadMonth;

function show(tab) {
  stopCamera();
  for (const s of document.querySelectorAll("section")) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll("nav button")) b.classList.toggle("active", b.dataset.tab === tab);
}
for (const b of document.querySelectorAll("nav button")) b.onclick = () => show(b.dataset.tab);

function renderProducts() {
  const q = $("search").value.trim().toLowerCase();
  $("results").replaceChildren(...Object.entries(products)
    .filter(([, p]) => q && p.name.toLowerCase().includes(q)).slice(0, 8)
    .map(([code, p]) => row(`${p.name} - ${p.price.toFixed(2)}`, ["+", () => addToCart(code)])));
  const s = $("stockSearch").value.trim().toLowerCase();
  $("stockList").replaceChildren(...Object.entries(products)
    .filter(([code, p]) => (!s || code.includes(s) || p.name.toLowerCase().includes(s)) && (!lowOnly || p.stock <= 5))
    .map(([code, p]) => {
    const buttons = [["تعديل", () => edit(code)], ["حذف", () => {
      if (confirm("تحذف " + p.name + "؟")) deleteDoc(doc(db, "products", code)).catch(fail);
    }]];
    const r = row(`${p.name} | ${p.price.toFixed(2)} | الكمية: ${p.stock}`, ...buttons);
    if (p.stock <= 5) r.classList.add("low");
    return r;
  }));
}
$("search").oninput = $("stockSearch").oninput = renderProducts;
$("lowOnly").onclick = () => {
  lowOnly = !lowOnly;
  $("lowOnly").classList.toggle("active", lowOnly);
  renderProducts();
};

function addToCart(code, delta = 1, fromScan = false) {
  const p = products[code];
  if (!p) return say("المنتج مش مسجل: " + code);
  if (fromScan && cart[code]) {
    say(p.name + " موجود في الفاتورة خلاص، زود الكمية من زرار +");
    navigator.vibrate?.([60, 60, 60]);
    $("cart").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (p.unit === "kg" && delta === 1) {
    delta = Number(prompt("الوزن بالكيلو لـ " + p.name + " (مثال 0.25)"));
    if (!(delta > 0)) return;
  } else if (p.unit === "kg") delta = -Infinity;
  const qty = r((cart[code]?.qty || 0) + delta);
  if (qty > p.stock) return say("المخزون مش كفاية");
  if (qty <= 0) delete cart[code];
  else cart[code] = { ...cart[code], code, name: p.name, price: p.price, cost: p.cost ?? null, qty };
  renderCart();
  if (fromScan) {
    beep();
    say("اتضاف: " + p.name);
    setTimeout(() => $("cart").scrollIntoView({ behavior: "smooth", block: "start" }), 100);
  }
}
const line = (i) => i.price * i.qty - (i.disc || 0);
const subtotal = () => Object.values(cart).reduce((s, i) => s + line(i), 0);
const total = () => r(Math.max(0, subtotal() - Number($("discount").value)));
function renderCart() {
  $("cart").replaceChildren(...Object.values(cart).reverse().map((i) =>
    row(`${i.name} × ${i.qty} = ${line(i).toFixed(2)}`,
      ["خصم", () => {
        const d = Number(prompt("قيمة الخصم على الصنف", i.disc || 0));
        if (d >= 0 && d <= i.price * i.qty) { i.disc = d; renderCart(); }
      }],
      ["+", () => addToCart(i.code)], ["-", () => addToCart(i.code, -1)])));
  $("total").textContent = total().toFixed(2);
  renderChange();
}
function renderChange() {
  const diff = Number($("paid").value) - total();
  $("change").textContent = !$("paid").value ? "" : diff >= 0 ? "الباقي للزبون: " + diff.toFixed(2) : "لسه ناقص: " + (-diff).toFixed(2);
}
$("paid").oninput = renderChange;
$("discount").oninput = renderCart;
function printSale(s) {
  $("receipt").textContent = ["هايبر أبو قمير", new Date(s.at).toLocaleString("ar-EG"), "------------",
    ...s.items.map((i) => `${i.name} × ${i.qty} = ${line(i).toFixed(2)}`),
    ...(s.discount ? ["خصم: " + s.discount.toFixed(2)] : []), ...(s.owed ? [`آجل على ${s.customer}: ${s.owed.toFixed(2)}`] : []),
    "------------", "الإجمالي: " + s.total.toFixed(2), "شكراً لزيارتكم"].join("\n");
  window.print();
}
$("print").onclick = () => printSale(lastSale);
$("scan").onsubmit = (e) => {
  e.preventDefault();
  addToCart($("code").value.trim(), 1, true);
  $("code").value = "";
};

$("checkout").onclick = () => {
  const items = Object.values(cart);
  if (!items.length) return say("الفاتورة فاضية");
  const customer = $("customer").value.trim(), credit = $("isCredit").checked;
  if (credit && !customer) return say("اكتب اسم الزبون");
  const owed = credit ? r(Math.max(0, total() - Number($("paid").value))) : 0;
  const batch = writeBatch(db);
  if (owed) batch.set(doc(collection(db, "debts")), { name: customer, amount: owed, at: Date.now(), by: auth.currentUser.email });
  lastSale = { items, total: total(), discount: Number($("discount").value), customer, owed, date: today(), at: Date.now(), seller: auth.currentUser.email };
  batch.set(doc(collection(db, "sales")), lastSale);
  for (const i of items) {
    if (products[i.code]) batch.update(doc(db, "products", i.code), { stock: increment(-i.qty) });
  }
  batch.commit().catch(fail);
  cart = {};
  $("paid").value = $("discount").value = $("customer").value = "";
  $("isCredit").checked = false;
  $("print").hidden = false;
  renderCart();
  say(navigator.onLine ? "✅ اتسجلت الفاتورة" : "✅ اتحفظت على الجهاز وهتترفع لما النت يرجع");
};
$("cancelSale").onclick = () => {
  if (!Object.keys(cart).length) return say("الفاتورة فاضية أصلاً");
  if (!confirm("تلغي الفاتورة دي خالص؟ مش هتتسجل في المبيعات ولا الأرباح")) return;
  cart = {};
  $("paid").value = $("discount").value = $("customer").value = "";
  $("isCredit").checked = false;
  renderCart();
  say("❌ اتلغت الفاتورة");
};

function edit(code) {
  const p = products[code];
  show("add");
  editing = { code, stock: p.stock };
  $("pCode").readOnly = true;
  $("pCode").value = code;
  $("pName").value = p.name;
  $("pUnit").value = p.unit || "";
  $("pPrice").value = p.price;
  $("pCost").value = p.cost ?? "";
  $("pStock").value = p.stock;
}
$("product").onsubmit = (e) => {
  e.preventDefault();
  const code = $("pCode").value.trim();
  if (!code || code.includes("/")) return say("باركود غير صالح");
  const old = products[code], isEdit = editing?.code === code;
  if (old && !isEdit && !confirm(`الباركود ده متسجل باسم "${old.name}". تكتب فوقه؟`)) return;
  const stock = Number($("pStock").value);
  setDoc(doc(db, "products", code), {
    name: $("pName").value.trim(),
    unit: $("pUnit").value,
    price: Number($("pPrice").value),
    cost: $("pCost").value === "" ? null : Number($("pCost").value),
    stock: isEdit ? increment(stock - editing.stock) : stock
  }, { merge: true }).catch(fail);
  resetProduct();
  say("✅ اتحفظ المنتج");
};
function resetProduct() {
  editing = null;
  $("product").reset();
  $("pCode").readOnly = false;
}
$("cancel").onclick = resetProduct;

function renderBills() {
  const valid = sales.filter((s) => !returned.has(s.id));
  const sum = (list) => list.reduce((a, s) => a + s.total, 0).toFixed(2);
  const todays = valid.filter((s) => s.date === today());
  const lines = valid.flatMap((s) => s.items);
  const profit = lines.some((i) => i.cost === null) ? "ناقص سعر شراء"
    : r(lines.reduce((a, i) => a + line(i) - i.cost * i.qty, 0) - valid.reduce((a, s) => a + (s.discount || 0), 0));
  const month = $("month").value;
  const spent = expenses.filter((e) => e.date.startsWith(month)).reduce((a, e) => a + e.amount, 0);
  const net = typeof profit === "string" ? profit : (profit - spent).toFixed(2);
  const by = {};
  for (const s of todays) by[s.seller] = (by[s.seller] || 0) + s.total - (s.owed || 0);
  for (const d of debts) if (d.amount < 0 && !d.back && new Date(d.at).toDateString() === new Date().toDateString()) by[d.by] = (by[d.by] || 0) - d.amount;
  const drawer = Object.entries(by).map(([n, v]) => row(`درج ${n.split("@")[0]}: المفروض ${v.toFixed(2)}`, ["تقفيل", () => {
    const got = prompt("الفلوس الموجودة في الدرج");
    if (got) say(`${n.split("@")[0]}: الفرق ${(Number(got) - v).toFixed(2)} (بالسالب يعني عجز)`);
  }]));
  const sellers = [...new Set(todays.map((s) => s.seller))]
    .map((n) => `${n.split("@")[0]}: ${sum(todays.filter((s) => s.seller === n))}`);
  const qty = {};
  for (const i of lines) qty[i.name] = (qty[i.name] || 0) + i.qty;
  const best = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([n, q], i) => `الأكثر مبيعاً ${i + 1}: ${n} (${q})`);
  $("summary").replaceChildren(
    ...[`مبيعات اليوم: ${sum(todays)}`, `مبيعات الشهر: ${sum(valid)}`, `ربح الشهر: ${profit}`, `مصروفات الشهر: ${spent.toFixed(2)}`, `صافي الربح: ${net}`, ...sellers, ...best].map((t) => row(t)), ...drawer);
  $("billList").replaceChildren(...sales.filter((s) => s.at > Number(localStorage.getItem("cleared_admin"))).map((s) => {
    const names = s.items.map((i) => `${i.name}×${i.qty}`).join("، ");
    const text = `${s.date} ${new Date(s.at).toLocaleTimeString("ar-EG")} | ${s.seller.split("@")[0]} | ${s.total.toFixed(2)} | ${names}`;
    return returned.has(s.id) ? row(text + " (مرتجعة)") : row(text, ["طباعة", () => printSale(s)], ["مرتجع", () => giveBack(s)]);
  }));
}
function giveBack(sale) {
  if (!confirm("ترجّع الفاتورة كلها؟")) return;
  const batch = writeBatch(db);
  batch.set(doc(db, "returns", sale.id), { at: Date.now() });
  if (sale.owed) batch.set(doc(collection(db, "debts")), { name: sale.customer, amount: -sale.owed, back: true, at: Date.now(), by: auth.currentUser.email });
  for (const i of sale.items) {
    if (products[i.code]) batch.update(doc(db, "products", i.code), { stock: increment(i.qty) });
  }
  batch.commit().catch(fail);
}

function stopCamera() {
  if (!camera) return;
  const running = camera;
  camera = null;
  running.stop().then(() => running.clear()).catch(() => {});
}
for (const button of document.querySelectorAll(".cam")) {
  button.onclick = () => {
    if (camera) return stopCamera();
    camera = new Html5Qrcode("camera");
    let last = "", at = 0;
    camera.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 140 } }, (text) => {
      if (!camera) return;
      if (button.dataset.target !== "code") {
        stopCamera();
        $("pCode").value = editing ? editing.code : text;
        return;
      }
      const now = Date.now(), same = text === last && now - at < 1500;
      last = text; at = now;
      if (same) return;
      addToCart(text, 1, true);
    }).catch(() => { camera = null; say("الكاميرا مش راضية تفتح، اسمح بالصلاحية"); });
  };
}

const net = () => { $("net").hidden = navigator.onLine; };
addEventListener("online", net);
addEventListener("offline", net);
net();

let photoTarget = "code";
for (const button of document.querySelectorAll(".pic")) {
  button.onclick = () => {
    stopCamera();
    photoTarget = button.dataset.target;
    $("photo").click();
  };
}
$("photo").onchange = async () => {
  const file = $("photo").files[0];
  if (!file) return;
  say("بقرا الصورة...");
  try {
    const text = await new Html5Qrcode("photoReader").scanFile(file, false);
    if (photoTarget === "code") {
      addToCart(text, 1, true);
    } else {
      $("pCode").value = editing ? editing.code : text;
      say("اتقرا الباركود: " + text);
    }
  } catch {
    say("مش قادر أقرا باركود من الصورة، جرّب صورة أوضح وقرّب على الباركود");
  }
  $("photo").value = "";
};

$("eye").onclick = () => {
  const hidden = $("pass").type === "password";
  $("pass").type = hidden ? "text" : "password";
  $("eye").textContent = hidden ? "🙈" : "👁️";
  $("eye").setAttribute("aria-label", hidden ? "إخفاء كلمة السر" : "إظهار كلمة السر");
};

function renderDebts() {
  const sums = {};
  for (const d of debts) sums[d.name] = r((sums[d.name] || 0) + d.amount);
  $("debtList").replaceChildren(...Object.entries(sums).filter(([, v]) => v !== 0).map(([name, v]) =>
    row(`${name}: عليه ${v.toFixed(2)}`, ["دفع", () => {
      const paid = Number(prompt("دفع كام؟"));
      if (paid > 0) setDoc(doc(collection(db, "debts")), { name, amount: -paid, at: Date.now(), by: auth.currentUser.email }).catch(fail);
    }])));
}
function renderMoney() {
  $("moneyList").replaceChildren(
    ...expenses.slice(0, 20).map((e) => row(`${e.date} | ${e.title}: ${e.amount}`)),
    ...purchases.slice(0, 20).map((p) => row(`${p.date} | ${p.supplier}: ${p.name} × ${p.qty} = ${r(p.qty * p.cost)}`)));
}
$("expense").onsubmit = (e) => {
  e.preventDefault();
  setDoc(doc(collection(db, "expenses")), { title: $("eTitle").value.trim(), amount: Number($("eAmount").value), date: today(), at: Date.now() }).catch(fail);
  e.target.reset();
  say("✅ اتسجل المصروف");
};
$("purchase").onsubmit = (e) => {
  e.preventDefault();
  const code = $("bCode").value.trim(), p = products[code];
  if (!p) return say("سجل المنتج الأول من إضافة منتج");
  const qty = Number($("bQty").value), cost = Number($("bCost").value);
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "purchases")), { supplier: $("bSupplier").value.trim(), code, name: p.name, qty, cost, date: today(), at: Date.now() });
  batch.update(doc(db, "products", code), { stock: increment(qty), cost });
  batch.commit().catch(fail);
  e.target.reset();
  say("✅ اتسجلت المشتريات");
};

const report = (c) => `${c.date} | ${c.by.split("@")[0]} | فواتير: ${c.count} | مبيعات: ${c.total.toFixed(2)} | المفروض: ${c.expected.toFixed(2)} | الموجود: ${c.got.toFixed(2)} | ${c.diff < 0 ? "عجز" : "زيادة"}: ${Math.abs(c.diff).toFixed(2)}`;
function myDay() {
  const list = mine.filter((s) => !myReturns.has(s.id));
  const total = r(list.reduce((a, s) => a + s.total, 0));
  const owed = r(list.reduce((a, s) => a + (s.owed || 0), 0));
  return { count: list.length, total, owed, expected: r(Number($("float").value) + total - owed) };
}
function renderClose() {
  const d = myDay(), me = auth.currentUser.email;
  const done = closings.find((c) => c.by === me && c.date === today());
  $("mySales").replaceChildren(...[`عدد الفواتير: ${d.count}`, `بعت النهارده بـ: ${d.total.toFixed(2)}`, `منهم آجل: ${d.owed.toFixed(2)}`,
    ...(done ? ["✅ اليوم اتقفل: " + report(done)] : [])].map((t) => row(t)));
  $("expected").textContent = "المفروض في الدرج: " + d.expected.toFixed(2);
  $("closing").hidden = !!done;
  const from = Number(localStorage.getItem("cleared_" + me));
  $("myBills").replaceChildren(...mine.filter((s) => s.at > from).sort((a, b) => b.at - a.at).map((s) => {
    const text = `${new Date(s.at).toLocaleTimeString("ar-EG")} | ${s.total.toFixed(2)} | ${s.items.map((i) => `${i.name}×${i.qty}`).join("، ")}${myReturns.has(s.id) ? " (مرتجعة)" : ""}`;
    return row(text, ["طباعة", () => printSale(s)]);
  }));
  $("closingList").replaceChildren(...closings.slice(0, 40).map((c) => row(report(c))));
}
$("float").oninput = renderClose;
$("closing").onsubmit = (e) => {
  e.preventDefault();
  if (!confirm("تقفّل اليوم؟ مش هتقدر تعدّل التقرير بعدها")) return;
  const d = myDay(), me = auth.currentUser.email, got = Number($("counted").value);
  setDoc(doc(db, "closings", today() + "_" + me), {
    by: me, date: today(), at: Date.now(), count: d.count, total: d.total, expected: d.expected, got, diff: r(got - d.expected)
  }).catch(fail);
  e.target.reset();
  say(navigator.onLine ? "✅ التقرير اتبعت للمدير" : "التقرير هيتبعت لما النت يرجع");
};
$("clearList").onclick = () => {
  if (!confirm("تمسح السجل من الشاشة؟ الفواتير هتفضل محفوظة عند المدير")) return;
  localStorage.setItem("cleared_" + auth.currentUser.email, Date.now());
  renderClose();
};
$("clearBills").onclick = () => {
  if (!confirm("تمسح السجل من الشاشة؟ الفواتير والأرباح هتفضل محفوظة")) return;
  localStorage.setItem("cleared_admin", Date.now());
  renderBills();
};
$("showBills").onclick = () => {
  localStorage.removeItem("cleared_admin");
  renderBills();
};
$("wipeBills").onclick = async () => {
  if (!navigator.onLine) return say("لازم النت يكون شغال");
  try {
    const all = await getDocsFromServer(collection(db, "sales"));
    if (all.empty) return say("مفيش فواتير");
    const rows = all.docs.map((d) => d.data()).map((s) =>
      [s.date, new Date(s.at).toLocaleTimeString("ar-EG"), s.seller, s.total, s.discount || 0, s.customer || "", s.items.map((i) => `${i.name}×${i.qty}`).join(" + ")]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeffالتاريخ,الوقت,البائع,الإجمالي,الخصم,الزبون,الأصناف\n" + rows.join("\n")], { type: "text/csv" }));
    link.download = "فواتير-" + today() + ".csv";
    link.click();
    if (prompt(`هيتمسح ${all.size} فاتورة ومش هترجع. اتأكد إن ملف النسخة نزل، واكتب: مسح`) !== "مسح") return say("ما اتمسحش حاجة");
    const returns = await getDocsFromServer(collection(db, "returns"));
    const refs = [...all.docs, ...returns.docs].map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    say("✅ اتمسح سجل الفواتير");
  } catch (e) { fail(e); }
};
$("exportBtn").onclick = () => {
  const list = Object.entries(products);
  if (!list.length) return say("مفيش منتجات");
  const cell = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = list.map(([code, p]) => [code, p.name, p.unit, p.price, p.cost, p.stock].map(cell).join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeffالباركود,الاسم,الوحدة,سعر البيع,سعر الشراء,الكمية\n" + rows.join("\n")], { type: "text/csv" }));
  link.download = "products-" + today() + ".csv";
  document.body.append(link);
  link.click();
  link.remove();
  say(`بيتنزل ملف فيه ${list.length} منتج، دوّر عليه في التنزيلات`);
};
function parseCsv(text) {
  const sep = text.split("\n")[0].includes(";") ? ";" : ",";
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], row = rows[rows.length - 1];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { row[row.length - 1] += c; i++; }
      else if (c === '"') quoted = false;
      else row[row.length - 1] += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  return rows.slice(1).filter((row) => row.length >= 6);
}
$("importBtn").onclick = () => $("importFile").click();
$("importFile").onchange = async () => {
  const file = $("importFile").files[0];
  if (!file) return;
  const all = parseCsv(await file.text());
  const fresh = all.map((row) => row.map((v) => v.trim())).filter(([code, name, , price, , stock]) =>
    code && !code.includes("/") && !/e\+/i.test(code) && !products[code] && name && price !== "" && Number(price) >= 0 && Number(stock) >= 0);
  $("importFile").value = "";
  if (!fresh.length) return say(`الملف فيه ${all.length} منتج، ومفيش جديد سليم يتضاف`);
  if (!confirm(`هيتضاف ${fresh.length} منتج:\n${fresh.slice(0, 10).map((row) => row[0] + " - " + row[1]).join("\n")}`)) return;
  for (let i = 0; i < fresh.length; i += 400) {
    const batch = writeBatch(db);
    for (const [code, name, unit, price, cost, stock] of fresh.slice(i, i + 400)) {
      batch.set(doc(db, "products", code), { name, unit, price: Number(price), cost: cost === "" ? null : Number(cost), stock: Number(stock) });
    }
    batch.commit().catch(fail);
  }
  say("✅ اتضاف " + fresh.length + " منتج");
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
