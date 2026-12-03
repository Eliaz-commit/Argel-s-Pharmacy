// Sell screen: scan or search, build the sale, take cash, complete. The server re-checks everything.
(() => {
  const $ = (id) => document.getElementById(id);
  const csrf = document.querySelector('meta[name="csrf"]').content;
  const fmt = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pesos = (c) => (c < 0 ? "-₱" : "₱") + fmt.format(Math.abs(c) / 100);
  const cart = new Map(); // item id -> {id, name, price_centavos, available, rx, unit, qty}
  let timer = null;

  function parseCash(text) {
    const s = text.replace(/[₱,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    const [p, c = ""] = s.split(".");
    return parseInt(p, 10) * 100 + parseInt((c + "00").slice(0, 2), 10);
  }

  async function lookup(q) {
    const r = await fetch("/sell/lookup?q=" + encodeURIComponent(q));
    return r.ok ? r.json() : [];
  }

  function showResults(rows) {
    const box = $("results");
    box.innerHTML = "";
    if ($("search").value.trim() && !rows.length) box.textContent = "No item found. Check the spelling, or ask the owner to add it.";
    for (const r of rows) {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<span></span><small></small>`;
      b.firstChild.textContent = r.name + (r.rx ? "  (Rx)" : "");
      b.lastChild.textContent = `${r.price} · ${r.available} in stock`;
      b.onclick = () => add(r);
      box.appendChild(b);
    }
  }

  function add(item) {
    const line = cart.get(item.id) || { ...item, qty: 0 };
    line.qty += 1;
    cart.set(item.id, line);
    $("search").value = "";
    $("results").innerHTML = "";
    render();
    $("search").focus();
  }

  function render() {
    const body = $("cart");
    body.innerHTML = "";
    let total = 0;
    for (const line of cart.values()) {
      total += line.qty * line.price_centavos;
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><span class="name"></span><div class="warn muted"></div></td><td class="num"></td>
        <td><button type="button" class="secondary minus" aria-label="One less">−</button>
            <input class="qty" inputmode="numeric" aria-label="Quantity">
            <button type="button" class="secondary plus" aria-label="One more">+</button></td>
        <td class="num"></td><td><button type="button" class="link remove">Remove</button></td>`;
      tr.querySelector(".name").textContent = line.name;
      tr.querySelector(".warn").textContent = line.qty > line.available ? `Only ${line.available} in stock` : "";
      tr.children[1].textContent = pesos(line.price_centavos);
      tr.children[3].textContent = pesos(line.qty * line.price_centavos);
      const qty = tr.querySelector(".qty");
      qty.value = line.qty;
      qty.onchange = () => { const n = parseInt(qty.value, 10); if (n > 0) line.qty = n; render(); };
      tr.querySelector(".minus").onclick = () => { if (line.qty > 1) line.qty -= 1; render(); };
      tr.querySelector(".plus").onclick = () => { line.qty += 1; render(); };
      tr.querySelector(".remove").onclick = () => { cart.delete(line.id); render(); };
      body.appendChild(tr);
    }
    if (!cart.size) body.innerHTML = '<tr><td colspan="5" class="muted">No items yet.</td></tr>';
    $("total").textContent = pesos(total);
    $("rx-box").hidden = ![...cart.values()].some((l) => l.rx);
    const cash = parseCash($("cash").value);
    $("change").textContent = !$("cash").value || cash === null ? "" :
      cash >= total ? `Change: ${pesos(cash - total)}` : `${pesos(total - cash)} short`;
    $("change").style.color = cash !== null && cash < total ? "var(--danger)" : "";
  }

  function reset() {
    cart.clear();
    $("cash").value = "";
    $("rx").checked = false;
    $("override").hidden = true;
    $("ov-pin").value = "";
    $("ov-reason").value = "";
    $("errors").hidden = true;
    render();
    $("search").focus();
  }

  $("search").addEventListener("input", () => {
    clearTimeout(timer);
    const q = $("search").value.trim();
    timer = setTimeout(async () => showResults(q ? await lookup(q) : []), 150);
  });

  $("search").addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    clearTimeout(timer);
    const q = $("search").value.trim();
    if (!q) return;
    const rows = await lookup(q);
    if (rows.length && (rows[0].barcode_match || rows.length === 1)) add(rows[0]); // scanner or single match
    else showResults(rows);
  });

  $("cash").addEventListener("input", render);
  $("clear").onclick = () => { if (!cart.size || confirm("Clear this sale?")) reset(); };

  $("complete").onclick = async () => {
    $("errors").hidden = true;
    $("done").hidden = true;
    const body = {
      lines: [...cart.values()].map((l) => ({ item_id: l.id, qty: l.qty })),
      cash: $("cash").value,
      rx_confirmed: $("rx").checked,
      override: $("override").hidden ? null :
        { owner_id: $("ov-owner").value, pin: $("ov-pin").value, reason: $("ov-reason").value },
    };
    $("complete").disabled = true;
    try {
      const r = await fetch("/sell/complete", {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body),
      });
      const data = await r.json().catch(() => ({ errors: ["Something went wrong. Reload the page and try again."] }));
      if (!r.ok) {
        $("errors").innerHTML = "";
        for (const m of data.errors || []) { const p = document.createElement("p"); p.textContent = m; $("errors").appendChild(p); }
        $("errors").hidden = false;
        if (data.needs_override) { $("override").hidden = false; $("ov-pin").value = ""; }
        return;
      }
      reset();
      $("done").innerHTML = `<p class="change"></p><p>Sale #${data.sale_id} saved. <a target="_blank">Print slip</a></p>`;
      $("done").firstChild.textContent = `Change: ${data.change}`;
      $("done").querySelector("a").href = data.slip_url;
      $("done").hidden = false;
    } catch {
      $("errors").textContent = "Could not reach the till. Check that the counter PC is on, then try again. The sale was not saved.";
      $("errors").hidden = false;
    } finally {
      $("complete").disabled = false;
    }
  };
})();
