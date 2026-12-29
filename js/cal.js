// Calendário (estilo Doctoralia / Sistema Atlas) ligado ao Supabase
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const toMin = h => { if (!h) return 0; const p = String(h).split(":"); return (+p[0]) * 60 + (+p[1] || 0); };
  const fromMin = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const norm = s => semAcento(nomeLimpo(s));
  const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const MESL = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const diaN = iso => +iso.slice(8, 10);
  const dowOf = iso => new Date(iso + "T12:00:00-04:00").getUTCDay(); // 12:00-04:00 = 16:00 UTC, mesmo dia
  const monday = iso => addDias(iso, -((dowOf(iso) + 6) % 7));
  const HSTART = 6, HEND = 22;
  const PALETA = ["#2F6DB5", "#C46E85", "#7A5BB0", "#0E8F8A", "#C0562B", "#5A6B7B", "#8A5A44", "#2F7F9E", "#A04F8F", "#4E6F9C", "#B0476A", "#5B5FA8"];
  const CANC = s => String(s || "").indexOf("cancelada") === 0;
  const STCHIP = { agendada: "info", confirmada: "info", realizada: "ok", faltou: "late", cancelada_paciente: "", cancelada_clinica: "" };
  const prefs = (() => { try { return JSON.parse(localStorage.getItem("calprefs") || "{}"); } catch (e) { return {}; } })();
  const salvaPrefs = () => { try { localStorage.setItem("calprefs", JSON.stringify({ hideP: C.hideP, hh2: C.hh, view: C.view, mv: C.mv })); } catch (e) {} };
  const C = { anchor: hojeISO(), view: prefs.view || "prof", mv: prefs.mv || "lista", hideP: prefs.hideP || {}, hh: prefs.hh2 || 96, cons: [], blq: [], range: null, cq: "", allCols: false, sideOpen: false, miniM: null, modal: null, area: "", mod: "" };
  window.CAL = C;

  const areaDe = id => (S.profs.find(p => p.id === id) || {}).area;
  const visP = id => !C.hideP[id] && (!C.area || areaDe(id) === C.area);
  const profsAtivos = () => S.profs.filter(p => p.ativo); // a agenda mostra sempre as duas empresas; o seletor Essência/Atlas vale para o resto do sistema
  // Cada profissional tem sempre a MESMA cor (Essência e Atlas), em qualquer login: a cor sai da posição fixa do nome nesta lista
  const ORDEM_COR = ["aline araujo", "ana barbara", "ana beatriz", "ana cristina", "ana paula", "cesar alcantara", "dayana flores", "angela maria", "edilcileia lima", "evellyn silva", "florence amanda", "flavia libia", "fernanda manuela", "hethelen awdry", "jhoanne luz", "juliana carolina", "juliane assuncao", "luis filipe", "mayna leal", "rebeca guimaraes", "ricardo oliveira", "rosemeire simoes"];
  const chaveCor = n => norm(String(n || "")).replace(/^dra?\.\s*/, "").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
  const corIdx = i => "hsl(" + Math.round((i * 137.508) % 360) + " " + (i % 3 === 0 ? 72 : 62) + "% " + (i % 2 ? 34 : 43) + "%)";
  const corProf = id => {
    const p = S.profs.find(x => x.id === id); if (p && p.cor) return p.cor;
    let i = ORDEM_COR.indexOf(chaveCor(p && p.nome));
    if (i < 0) { let hs = 0; for (const ch of String(id)) hs = (hs * 31 + ch.charCodeAt(0)) >>> 0; i = ORDEM_COR.length + (hs % 40); }
    return corIdx(i);
  };
  const iniciais = nome => { const n = String(nome || "?").trim().split(" ").filter(Boolean); return ((n[0] || "?").charAt(0) + (n.length > 1 ? n[n.length - 1].charAt(0) : (n[0] || "").charAt(1))).toUpperCase(); };
  const avatar = p => '<span class="avatar" style="--c:' + corProf(p.id) + '">' + esc(iniciais(p.nome)) + "</span>";
  const statusIcone = st => ({ agendada: "○", confirmada: "✓", realizada: "✓✓", faltou: "✕", cancelada_paciente: "–", cancelada_clinica: "–" }[st] || "");
  const pagoTotal = c => (c.pagamentos || []).reduce((s, x) => s + (Number(x.valor) || 0), 0);
  const saldoC = c => c.pacoteId ? 0 : Math.max(0, Math.round(((Number(c.valor) || 0) - pagoTotal(c)) * 100) / 100);
  const quitado = c => (Number(c.valor) || 0) <= 0 || saldoC(c) <= 0;
  const pagBadge = c => { if (c.pacoteId) return { cls: "", txt: "pacote" }; if (quitado(c)) return { cls: "", txt: "pago" }; return pagoTotal(c) > 0 ? { cls: " pend", txt: "parcial" } : { cls: " pend", txt: "a receber" }; };
  const proNome = id => (S.profs.find(p => p.id === id) || {}).nome || "Profissional";
  const profAtivo = id => { const p = S.profs.find(x => x.id === id); return !p || p.ativo; };
  const empCods = p => (p.empresas || []).map(id => (S.emps.find(e => e.id === id) || {}).codigo);
  const empTipo = p => { const c = empCods(p), e = c.includes("essencia"), a = c.includes("atlas"); return e && a ? "ea" : (a ? "a" : "e"); };
  const empRot = p => ({ e: "Essência", a: "Atlas", ea: "Essência + Atlas" }[empTipo(p)]);
  const etag = p => '<span class="etag ' + empTipo(p) + '">' + empRot(p) + "</span>";
  const emk = c => '<i class="emk ' + (empDoCons(c) === "Atlas" ? "a" : "e") + '" title="' + empDoCons(c) + '">' + (empDoCons(c) === "Atlas" ? "A" : "E") + "</i>";
  const tagEmp = id => { const at = (S.emps.find(e => e.id === id) || {}).codigo === "atlas"; return '<span class="etag ' + (at ? "a" : "e") + '">' + (at ? "Atlas" : "Essência") + "</span>"; };
  const empDoCons = c => (S.emps.find(e => e.id === c.empresaId) || {}).codigo === "atlas" ? "Atlas" : "Essência";

  // ---------- dados ----------
  function mapAg(r) {
    const ini = new Date(r.inicio), fim = new Date(r.fim);
    return { id: r.id, empresaId: r.empresa_id, profissionalId: r.profissional_id, pacienteId: r.paciente_id, pacienteNome: r.paciente ? r.paciente.nome : "Paciente", data: diaDe(r.inicio), hora: hhmm(r.inicio),
      duracao: Math.max(5, Math.round((fim - ini) / 60000)), servico: r.servico ? r.servico.nome : "", servicoId: r.servico_id, valor: Number(r.valor) || 0, status: r.status,
      pagamentos: (r.pagamentos || []).map(p => ({ id: p.id, valor: Number(p.valor), forma: p.forma, data: diaDe(p.pago_em), cv: p.nsu_cv || "" })), obs: r.comentario || "", modalidade: r.modalidade || "presencial", pacoteId: r.pacote_id, pacoteNum: r.pacote ? r.pacote.numero : null };
  }
  async function carrega(force) {
    const m0 = C.anchor.slice(0, 7) + "-01", ini = monday(addDias(m0, -7)), fim = addDias(ini, 49);
    if (!force && C.range && C.anchor >= C.range[0] && addDias(C.anchor, 7) < C.range[1]) return;
    // mês do anchor (+ margens da semana) — recarrega quando sair dele
    const a = toISO(ini, "00:00"), b = toISO(fim, "00:00");
    const seq = (C.seq = (C.seq || 0) + 1); C.busy = (C.busy || 0) + 1;
    try {
      const [ags, bl] = await Promise.all([
        ok(sb.from("agendamentos").select("*,paciente:pacientes(nome),servico:servicos(nome),pacote:pacotes(numero),pagamentos(id,valor,forma,pago_em,nsu_cv)").gte("inicio", a).lt("inicio", b).order("inicio").limit(3000)),
        ok(sb.from("bloqueios").select("*").lt("inicio", b).gt("fim", a).limit(3000))]);
      const pk = await carregaPk(ags);
      if (seq !== C.seq) return; // já há uma busca mais nova: não sobrescreve com dado antigo
      C.cons = ags.map(mapAg); C.blq = bl; C.pk = pk; C.range = [ini, fim];
    } finally { C.busy--; }
  }
  async function carregaPk(ags) {
    const ids = [...new Set(ags.filter(a => a.pacote_id).map(a => a.pacote_id))], pk = {};
    for (let i = 0; i < ids.length; i += 60) {
      const ch = ids.slice(i, i + 60);
      const [pcs, ss, pgs] = await Promise.all([ok(sb.from("pacotes").select("id,numero,tipo,sessoes_total,valor,valor_pago,vendido_em").in("id", ch)), ok(sb.from("agendamentos").select("id,pacote_id,inicio,status").in("pacote_id", ch).order("inicio").limit(2000)), ok(sb.from("pagamentos").select("pacote_id,valor").in("pacote_id", ch).limit(2000))]);
      pcs.forEach(p => { const st = pkStats(p.sessoes_total, ss.filter(x => x.pacote_id === p.id)); pk[p.id] = Object.assign({ numero: p.numero, tipo: p.tipo, valor: p.valor, pago: Math.max(Number(p.valor_pago) || 0, pgs.filter(x => x.pacote_id === p.id).reduce((s, x) => s + Number(x.valor), 0)) }, st); });
    }
    return pk;
  }
  const pkDe = c => c.pacoteId && C.pk && C.pk[c.pacoteId];
  const consVis = () => C.cons.filter(c => profAtivo(c.profissionalId) && !CANC(c.status) && (!C.mod || (c.modalidade || "presencial") === C.mod));
  function blqDia(b, d) {
    const ds = new Date(toISO(d, "00:00")).getTime(), de = ds + 86400000, s = new Date(b.inicio).getTime(), e = new Date(b.fim).getTime();
    if (e <= ds || s >= de) return null;
    if (b.dia_todo) return { a: 0, b: 1440 };
    return { a: Math.max(0, Math.round((s - ds) / 60000)), b: Math.min(1440, Math.round((e - ds) / 60000)) };
  }

  // ---------- layout dos eventos (colunas lado a lado quando se sobrepõem) ----------
  function layoutDay(evs) {
    evs = evs.slice().sort((a, b) => toMin(a.hora) - toMin(b.hora) || (b.duracao || 60) - (a.duracao || 60));
    const out = []; let cluster = [], end = -1;
    function flush() {
      const lanes = []; cluster.forEach(e => { const s = toMin(e.hora); let l = 0; while (lanes[l] !== undefined && lanes[l] > s) l++; lanes[l] = s + (e.duracao || 60); e._lane = l; });
      const cs = Math.min(...cluster.map(e => toMin(e.hora))), ce = Math.max(...cluster.map(e => toMin(e.hora) + (e.duracao || 60)));
      cluster.forEach(e => { e._n = lanes.length; e._cs = cs; e._ce = ce; e._cn = cluster.length; out.push(e); }); cluster = []; end = -1;
    }
    evs.forEach(e => { const s = toMin(e.hora), f = s + (e.duracao || 60); if (cluster.length && s >= end) flush(); cluster.push(e); end = Math.max(end, f); });
    if (cluster.length) flush();
    return out;
  }
  const rangeDays = () => (C.view === "prof") ? [C.anchor] : (C.view === "mes") ? (function () { const f = C.anchor.slice(0, 7) + "-01", ini = addDias(f, -((dowOf(f) + 6) % 7)); return Array.from({ length: 42 }, (_, i) => addDias(ini, i)); })() : (function () { const m = monday(C.anchor), o = []; for (let i = 0; i < 7; i++) o.push(addDias(m, i)); return o; })();

  // ---------- peças ----------
  function miniCal() {
    if (C.miniFor !== C.anchor) { C.miniM = C.anchor.slice(0, 7); C.miniFor = C.anchor; }
    const y = +C.miniM.slice(0, 4), m = +C.miniM.slice(5, 7), off = (dowOf(C.miniM + "-01") + 6) % 7, hoje = hojeISO(), has = {}, cells = [];
    consVis().forEach(c => { if (!CANC(c.status) && visP(c.profissionalId)) has[c.data] = 1; });
    for (let i = 0; i < 42; i++) { const iso = addDias(C.miniM + "-01", i - off), out = iso.slice(0, 7) !== C.miniM;
      cells.push('<button type="button" data-act="minipick" data-d="' + iso + '" class="' + (out ? "out " : "") + (iso === hoje ? "today " : "") + (iso === C.anchor ? "sel " : "") + (has[iso] ? "has" : "") + '">' + diaN(iso) + "</button>"); }
    return '<div class="minihead"><button type="button" class="xbtn" data-act="minav" data-n="-1" aria-label="Mês anterior">‹</button><span>' + MESL[m - 1] + " " + y + '</span><button type="button" class="xbtn" data-act="minav" data-n="1" aria-label="Próximo mês">›</button></div>' +
      '<div class="minigrid">' + ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(x => '<div class="dw">' + x + "</div>").join("") + cells.join("") + "</div>";
  }
  function agList() {
    if (ehProf()) return "";
    const todos = profsAtivos(), lista = todos.filter(p => !C.area || p.area === C.area), oc = lista.some(p => C.hideP[p.id]), areas = [...new Set(todos.map(p => p.area).filter(Boolean))].sort();
    const selArea = areas.length > 1 ? '<div class="lbl" style="margin:16px 0 6px">Especialidade</div><select id="areaSel" class="areasel"><option value="">Todas as especialidades</option>' + areas.map(a => '<option value="' + esc(a) + '"' + (C.area === a ? " selected" : "") + ">" + esc(a) + "</option>").join("") + "</select>" : "";
    const grupo = (tipo, titulo) => { const ps = lista.filter(p => empTipo(p) === tipo); if (!ps.length) return "";
      return '<div class="grp"><span class="etag ' + tipo + '">' + titulo + "</span></div>" + ps.map(p => '<label style="--c:' + corProf(p.id) + '"><input type="checkbox" data-act="agtoggle" data-id="' + esc(p.id) + '"' + (visP(p.id) ? " checked" : "") + ">" + avatar(p) + '<span class="agn"><b>' + esc(p.nome) + "</b><small>" + esc(p.area || "") + "</small></span></label>").join(""); };
    const selEnd = '<div class="lbl" style="margin:16px 0 6px">Endereço</div><select id="modSel" class="areasel"><option value="">Todos os endereços</option><option value="presencial"' + (C.mod === "presencial" ? " selected" : "") + '>R. Verônica Cristina, 46 (presencial)</option><option value="online"' + (C.mod === "online" ? " selected" : "") + ">Telemedicina (online)</option></select>";
    return selEnd + selArea + '<div class="lbl" style="margin:16px 0 6px;display:flex;justify-content:space-between;align-items:center"><span>Agendas</span>' + (oc ? '<button type="button" class="btn btn-ghost btn-sm" data-act="agall">Marcar todas</button>' : "") + '</div><input id="agQ" type="search" class="areasel" placeholder="Buscar por agenda" style="margin-bottom:6px"><div class="agl">' +
      grupo("e", "Essência") + grupo("a", "Atlas") + grupo("ea", "Essência + Atlas") + "</div>";
  }
  // Confirmações de hoje (como no Doctoralia): quem já confirmou e quem ainda falta; a recepção confirma com um clique e o profissional vê o ✓ na própria agenda
  function confHoje() {
    const hj = hojeISO(), L = consVis().filter(c => c.data === hj && !CANC(c.status) && c.status !== "realizada" && c.status !== "faltou" && visP(c.profissionalId)).sort((a, b) => a.hora.localeCompare(b.hora));
    if (!L.length) return "";
    const nc = L.filter(c => c.status === "confirmada").length, gest = ehGestao();
    return '<div class="lbl" style="margin:16px 0 4px">Confirmações de hoje</div><div class="meta" style="margin-bottom:6px">✓ ' + nc + " confirmada" + (nc === 1 ? "" : "s") + " · ○ " + (L.length - nc) + ' aguardando</div><div class="confl">' +
      L.map(c => '<div class="confr"><span class="confh">' + esc(c.hora) + '</span><span class="confn"><b>' + esc(c.pacienteNome) + "</b><small>" + esc(nomeC(proNome(c.profissionalId))) + "</small></span>" +
        (c.status === "confirmada" ? '<span class="chip ok" title="Confirmada">✓</span>' : (gest ? '<button type="button" class="btn btn-ghost btn-sm" data-act="confirmar" data-id="' + esc(c.id) + '">Confirmar</button>' : '<span class="chip" title="Aguardando confirmação">○</span>')) + "</div>").join("") + "</div>";
  }
  function mesHtml(days, cons, cqn) {
    const hoje = hojeISO(), mm = C.anchor.slice(0, 7);
    let out = '<div class="mesg"><div class="mesh">' + ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(x => "<div>" + x + "</div>").join("") + '</div><div class="mesb">';
    days.forEach(d => {
      const its = cons.filter(c => c.data === d && (!cqn || norm(c.pacienteNome).indexOf(cqn) !== -1)).sort((a, b) => a.hora.localeCompare(b.hora));
      out += '<div class="mesc' + (d.slice(0, 7) !== mm ? " out" : "") + (d === hoje ? " today" : "") + '" data-act="goday" data-d="' + d + '"><div class="mesn">' + diaN(d) + (its.length ? "<small>" + its.length + "</small>" : "") + "</div>" +
        its.slice(0, 3).map(c => '<div class="mesv' + (pendente(c) ? " pend" : "") + '" data-act="cons" data-id="' + esc(c.id) + '" style="--c:' + corProf(c.profissionalId) + '" title="' + esc(c.hora + " · " + c.pacienteNome + " · " + proNome(c.profissionalId)) + '"><b>' + esc(c.hora) + "</b> " + esc(nomeC(c.pacienteNome)) + "</div>").join("") + (its.length > 3 ? '<div class="mesm">+' + (its.length - 3) + " mais</div>" : "") + "</div>";
    });
    return out + "</div></div>";
  }
  function listaHtml(cons) {
    const rows = cons.slice().sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
    if (!rows.length) return '<div class="empty">Nenhuma consulta neste período.</div>';
    let out = '<div class="tbl"><div class="tr th cols-lista"><div>Horário</div><div>Paciente</div><div>Serviço</div><div>Profissional</div><div>Situação</div><div class="num">Pagamento</div></div>', cur = "";
    rows.forEach(c => {
      if (c.data !== cur) { cur = c.data; out += '<div class="tr foot" style="grid-template-columns:1fr;min-width:0;text-transform:capitalize">' + esc(diaSemana(c.data)) + (c.data === hojeISO() ? " · hoje" : "") + "</div>"; }
      const pr = S.profs.find(p => p.id === c.profissionalId) || { nome: "Profissional", id: c.profissionalId }, pb = pagBadge(c);
      out += '<div class="tr click cols-lista' + (pendente(c) ? " pend" : "") + '" data-act="cons" data-id="' + esc(c.id) + '"><div>' + esc(c.hora) + " – " + esc(fromMin(toMin(c.hora) + c.duracao)) + '</div><div><div class="name">' + esc(c.pacienteNome) + "</div>" + (c.obs ? '<div class="meta">📝 ' + esc(c.obs) + "</div>" : "") + "</div><div>" + esc(c.servico) + (c.modalidade === "online" ? ' <span class="chip info">💻 online</span>' : "") + (c.pacoteNum ? '<div class="meta">Pacote #' + c.pacoteNum + ' ' + (pkDe(c) ? pkValHtml(pkDe(c).valor) + (pkDe(c).pos[c.id] ? ' · sessão ' + pkDe(c).pos[c.id] + '/' + pkDe(c).total : '') : '') + '</div>' : '') + '</div><div style="display:flex;align-items:center;gap:8px;min-width:0">' + avatar(pr) + "<span>" + esc(pr.nome) + '</span></div><div><span class="chip ' + (STCHIP[c.status] || "") + '">' + esc(STATUS[c.status] || c.status) + '</span></div><div class="num">' +
        ((c.valor > 0 && !CANC(c.status) && c.status !== "faltou") ? '<span class="chip ' + ((pb.txt === "pago" || pb.txt === "pacote") ? "ok" : "warn") + '">' + pb.txt + " · " + brl(c.valor) + "</span>" : "—") + "</div></div>";
    });
    return out + "</div>";
  }

  // Presença: consulta já iniciada e ainda sem Compareceu/Faltou/Desmarcou (mesma regra do "Fechar dia")
  const aberta = st => st === "agendada" || st === "confirmada";
  const pendente = c => ehGestao() && aberta(c.status) && c.data >= FD_INICIO && new Date(toISO(c.data, c.hora)) <= new Date();
  const PRESENCA = { realizada: "Compareceu", faltou: "Faltou", cancelada_paciente: "Desmarcou" };
  function barraDesfazer(msg, fn) {
    const t = h("div", { class: "toast undo" }, h("span", {}, msg), h("button", { type: "button", onclick: () => { t.remove(); fn(); } }, "Desfazer"));
    $("toasts").append(t); setTimeout(() => t.remove(), 8000);
  }
  async function marcaPresenca(el) {
    const c = C.cons.find(x => x.id === el.dataset.id), novo = el.dataset.s; if (!c || !PRESENCA[novo]) return;
    if (novo === "cancelada_paciente" && !confirm("Desmarcar " + c.pacienteNome + " (" + fmtData(toISO(c.data, c.hora)).slice(0, 5) + " às " + c.hora + ")?\n\nSó esta consulta é cancelada. As próximas continuam marcadas.")) return;
    const box = el.closest(".mpres"); if (box) box.querySelectorAll("button").forEach(b => { b.disabled = true; });
    const antes = c.status;
    try {
      const r = await ok(sb.from("agendamentos").update({ status: novo }).eq("id", c.id).in("status", ["agendada", "confirmada"]).select("id"));
      if (!r.length) toast("Não foi marcado: a consulta já tinha sido alterada ou você não tem permissão.", true);
      else barraDesfazer(c.pacienteNome + ": " + PRESENCA[novo], () => desfazPresenca(c.id, novo, antes));
    } catch (e) { toast("Não foi marcado. " + e.message, true); }
    await recarrega(true);
  }
  async function desfazPresenca(id, novo, antes) {
    try {
      const r = await ok(sb.from("agendamentos").update({ status: antes }).eq("id", id).eq("status", novo).select("id"));
      if (!r.length) toast("Não deu para desfazer: a consulta já foi alterada.", true); else toast("Desfeito.");
    } catch (e) { toast("Não deu para desfazer. " + e.message, true); }
    await recarrega(true);
  }

  const isMob = () => window.innerWidth < 700;
  const nomeC = n => String(n || "").replace(/^Dra?\.\s+/i, "").split(" ")[0];
  // Celular: em vez da grade (que exige rolar para os lados), uma lista compacta por horário
  function mobLista(cons, days, cqn) {
    const hoje = hojeISO(), pro = ehProf(), gestao = ehGestao(); let out = '<div class="mlist">', n = 0;
    days.forEach(d => {
      const its = cons.filter(c => c.data === d && (!cqn || norm(c.pacienteNome).indexOf(cqn) !== -1)).map(c => ({ k: toMin(c.hora), t: "c", c }));
      if (!cqn) { const seen = {}; C.blq.filter(b => visP(b.profissional_id) && profAtivo(b.profissional_id)).forEach(b => { const r = blqDia(b, d); if (!r) return; const key = r.a + "|" + r.b + "|" + (b.comentario || ""); if (seen[key]) { seen[key].n++; return; } seen[key] = { k: r.a, t: "b", b, r, n: 1 }; its.push(seen[key]); }); }
      its.sort((x, y) => x.k - y.k || (x.t === "b" ? 1 : -1));
      const qtd = its.filter(i => i.t === "c").length; n += qtd;
      if (days.length > 1) out += '<div class="mday' + (d === hoje ? " today" : "") + '" data-act="goday" data-d="' + d + '"><span>' + esc(diaSemana(d)) + (d === hoje ? " · hoje" : "") + "</span><small>" + (qtd ? qtd + " consulta" + (qtd === 1 ? "" : "s") : "livre") + "</small></div>";
      if (!its.length) { if (days.length === 1) out += '<div class="mempty">' + (cqn ? "Nenhuma consulta encontrada neste dia." : "Nenhuma consulta neste dia.<br>Toque em <b>+ Nova consulta</b> para agendar.") + "</div>"; return; }
      its.forEach(i => {
        if (i.t === "b") { const todo = i.r.a === 0 && i.r.b === 1440, nome = (pro && i.b.criado_por !== S.perfil.id) ? "Horário bloqueado" : (i.b.comentario || "Bloqueio"); out += '<div class="mrow mblk" data-act="blq" data-id="' + esc(i.b.id) + '"><div class="mt">' + (todo ? "<b>Dia</b><small>todo</small>" : "<b>" + fromMin(i.r.a) + "</b><small>" + fromMin(i.r.b) + "</small>") + '</div><div class="mb"><div class="mn">🔒 ' + esc(nome) + "</div>" + (pro ? "" : '<div class="ms">' + (i.n > 1 ? i.n + " agendas" : esc(nomeC(proNome(i.b.profissional_id)))) + "</div>") + "</div><div></div></div>"; return; }
        const c = i.c, fim = fromMin(toMin(c.hora) + c.duracao), pb = pagBadge(c), pr = proNome(c.profissionalId);
        const pay = (c.valor > 0 && !CANC(c.status) && c.status !== "faltou" && gestao) ? '<span class="chip ' + ((pb.txt === "pago" || pb.txt === "pacote") ? "ok" : "warn") + '">' + pb.txt + "</span>" : "";
        const pend = pendente(c), bt = (st, rot, cls) => '<button type="button"' + (cls ? ' class="' + cls + '"' : "") + ' data-act="presenca" data-s="' + st + '" data-id="' + esc(c.id) + '">' + rot + "</button>";
        const pres = pend ? '<div class="mpres" data-act="nada">' + bt("realizada", "✓ Compareceu", "sim") + bt("faltou", "Faltou") + bt("cancelada_paciente", "Desmarcou") + "</div>" : "";
        out += '<div class="mrow' + (pend ? " pend" : "") + '" data-act="cons" data-id="' + esc(c.id) + '" style="--c:' + corProf(c.profissionalId) + '"><div class="mt"><b>' + esc(c.hora) + "</b><small>" + esc(fim) + '</small></div><div class="mb"><div class="mn">' + esc(c.pacienteNome) + emk(c) + (c.modalidade === "online" ? ' <span class="chip info onl2">💻 online</span>' : "") + '</div><div class="ms">' + (pro ? "" : esc(nomeC(pr)) + " · ") + esc(c.servico || "Consulta") + (c.pacoteNum ? " · pacote #" + c.pacoteNum : "") + (c.obs ? " · 📝" : "") + '</div></div><div class="mr"><span class="chip ' + (STCHIP[c.status] || "") + '">' + esc(STATUS[c.status] || c.status) + "</span>" + pay + "</div>" + pres + "</div>";
      });
    });
    return out + "</div>";
  }

  function html() {
    const mobile = isMob();
    if (mobile) { if (["lista", "dia", "sem"].indexOf(C.mv) === -1) C.mv = "lista"; C.view = C.mv === "sem" ? "semana" : "prof"; }
    const HH = (mobile && C.mv === "sem") ? 46 : C.hh; document.documentElement.style.setProperty("--hh", HH + "px");
    const days = rangeDays(), hoje = hojeISO(), dia1 = C.view === "prof", cqn = norm(C.cq);
    const title = dia1 ? (DOW[dowOf(days[0])] + ", " + diaN(days[0]) + " de " + MES[+days[0].slice(5, 7) - 1] + " de " + days[0].slice(0, 4)) : C.view === "mes" ? MESL[+C.anchor.slice(5, 7) - 1] + " " + C.anchor.slice(0, 4) : (diaN(days[0]) + " " + MES[+days[0].slice(5, 7) - 1] + " – " + diaN(days[6]) + " " + MES[+days[6].slice(5, 7) - 1] + " " + days[6].slice(0, 4));
    const gestao = ehGestao();
    const wk = (function () { const m = monday(C.anchor), o = []; for (let i = 0; i < 7; i++) o.push(addDias(m, i)); return o; })();
    const strip7 = '<div class="daystrip">' + wk.map(d => '<button type="button" data-act="pickday" data-d="' + d + '" class="' + (d === C.anchor ? "sel " : "") + (d === hoje ? "today" : "") + '"><small>' + DOW[dowOf(d)] + "</small>" + diaN(d) + "</button>").join("") + "</div>";
    const tb = '<div class="toolbar"><button class="btn btn-ghost only-narrow tb-ag" data-act="sidetoggle">Agendas</button><button class="btn btn-ghost tb-hoje" data-act="hoje">Hoje</button><button class="btn btn-ghost tb-prev" data-act="nav" data-n="-1" aria-label="Anterior">‹</button><button class="btn btn-ghost tb-next" data-act="nav" data-n="1" aria-label="Próximo">›</button>' +
      '<div class="range tb-range">' + esc(title) + '</div><span class="grow"></span><input type="search" id="cqIn" class="tb-search" placeholder="Buscar paciente na agenda" value="' + esc(C.cq) + '" style="width:min(230px,100%)">' +
      (C.view === "lista" || C.view === "mes" ? "" : '<div class="seg tb-zoom"><button data-act="zoom" data-n="-1" aria-label="Diminuir">−</button><button data-act="zoom" data-n="1" aria-label="Ampliar">+</button></div>') +
      '<div class="seg tb-mv">' + [["lista", "Horário"], ["dia", "Dia"], ["sem", "Semana"]].map(m => '<button data-act="mv" data-m="' + m[0] + '" class="' + (C.mv === m[0] ? "on" : "") + '">' + m[1] + "</button>").join("") + "</div>" +
      '<select id="viewSel" class="tb-view viewsel" aria-label="Visão">' + [["prof", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["lista", "Lista"]].map(v => '<option value="' + v[0] + '"' + (C.view === v[0] ? " selected" : "") + ">" + v[1] + "</option>").join("") + "</select>" +
      (C.view === "prof" && !mobile && !ehProf() ? '<button class="btn btn-ghost tb-all" data-act="allcols">' + (C.allCols ? "Só com consultas" : "Mostrar todos") + "</button>" : "") +
      (gestao || ehProf() ? '<button class="btn btn-primary tb-new" data-act="newcons">+ Nova consulta</button>' : "") + strip7 + "</div>";
    const side = '<aside class="agside' + (C.sideOpen ? " open" : "") + '">' + '<div class="lgd"><span class="lgc e">E</span> Essência <span class="lgc a">A</span> Atlas</div>' + miniCal() + (gestao ? '<div class="agk"><button type="button" class="lk" data-act="espera">📋 Lista de espera</button><button type="button" class="lk" data-act="newblq">🔒 Bloquear datas</button></div>' : (ehProf() ? '<div class="agk"><button type="button" class="lk" data-act="newblq">🔒 Bloquear datas</button></div>' : "")) + confHoje() + agList() + "</aside>";
    const cons = consVis().filter(c => days.indexOf(c.data) !== -1 && visP(c.profissionalId));
    const vis = cons.filter(c => !CANC(c.status)), recv = vis.reduce((a, c) => a + pagoTotal(c), 0), aber = vis.filter(c => c.status === "realizada").reduce((a, c) => a + saldoC(c), 0);
    const achou = cqn ? vis.filter(c => norm(c.pacienteNome).indexOf(cqn) !== -1).length : 0;
    const semPres = vis.filter(pendente).length;
    const strip = '<div class="strip"><span><b>' + vis.length + "</b> consulta" + (vis.length === 1 ? "" : "s") + " no período</span>" + (gestao ? "<span>Recebido <b>" + brl(recv) + "</b></span><span>A receber (realizadas) <b>" + brl(aber) + "</b></span>" : "") + (cqn ? "<span><b>" + achou + "</b> encontrada(s) para “" + esc(C.cq) + "”</span>" : (gestao ? "<span>Clique em um horário vazio para agendar.</span>" : "")) + (semPres ? '<a class="strip-pend" href="#/fechar?d=tudo">' + semPres + " sem presença marcada aqui · ver todas ›</a>" : "") + "</div>";
    const doPeriodo = C.cons.filter(c => days.indexOf(c.data) !== -1 && profAtivo(c.profissionalId) && !CANC(c.status)), ocultas = doPeriodo.length - cons.length;
    const motivos = ocultas > 0 ? [
      doPeriodo.some(c => C.hideP[c.profissionalId]) && "profissional desmarcado em Agendas",
      C.area && "filtro de especialidade", C.mod && "filtro de endereço"].filter(Boolean) : [];
    const aviso = ocultas > 0 ? '<div class="ocultas" role="alert"><span><b>' + ocultas + "</b> consulta" + (ocultas === 1 ? " oculta" : "s ocultas") + " neste período: " + esc(motivos.join(", ")) + '.</span><button type="button" class="btn btn-primary btn-sm" data-act="vertudo">Mostrar todas</button></div>' : "";
    let corpo;
    if (mobile && C.mv === "lista") corpo = mobLista(cons, days, cqn);
    else if (!mobile && C.view === "mes") corpo = mesHtml(days, cons, cqn);
    else if (!mobile && C.view === "lista") corpo = listaHtml(cqn ? cons.filter(c => norm(c.pacienteNome).indexOf(cqn) !== -1) : cons);
    else {
      let defs;
      if (C.view === "prof" && !mobile) {
        const base = S.profs.filter(p => p.ativo && visP(p.id));
        const com = base.filter(p => cons.some(c => c.profissionalId === p.id) || C.blq.some(b => b.profissional_id === p.id && blqDia(b, days[0])));
        defs = ((C.allCols || !com.length) ? base : com).map(p => ({ d: days[0], p }));
      } else defs = days.map(d => ({ d, p: null }));
      if (!defs.length) corpo = '<div class="empty"><b>Nenhuma agenda marcada.</b><br>Marque ao menos um profissional em <b>Agendas</b>.</div>';
      else {
        const n = defs.length, total = (HEND - HSTART) * HH, mob = mobile, minc = mob ? 0 : (C.view === "prof" ? 190 : 150), gw = mob ? (C.mv === "sem" ? 34 : 42) : 52, grid = gw + "px repeat(" + n + ",minmax(" + minc + "px,1fr))";
        const head = '<div class="calhead" style="grid-template-columns:' + grid + '"><div></div>' + defs.map(df => {
          if (df.p) return '<div class="dh prof" style="--c:' + corProf(df.p.id) + '" title="' + esc(df.p.nome) + '">' + avatar(df.p) + '<span class="pn"><b>' + esc(df.p.nome) + "</b><small>" + esc(df.p.area || "") + " • " + empRot(df.p) + "</small></span></div>";
          return '<div class="dh' + (df.d === hoje ? " today" : "") + '" data-act="goday" data-d="' + df.d + '"><small>' + DOW[dowOf(df.d)] + "</small>" + (df.d === hoje ? "<b>" + diaN(df.d) + "</b>" : diaN(df.d)) + "</div>";
        }).join("") + "</div>";
        const gutter = '<div class="gutter" style="height:' + total + 'px">' + Array.from({ length: (HEND - HSTART) * 2 }, (_, i) => '<div class="hl' + (i % 2 ? " half" : "") + '" style="top:' + (i * HH / 2) + 'px">' + pad(HSTART + Math.floor(i / 2)) + (i % 2 ? ":30" : ":00") + "</div>").join("") + "</div>";
        const agora = new Date(), nowMin = +agora.toLocaleTimeString("sv-SE", { timeZone: TZ, hour: "2-digit" }) * 60 + +agora.toLocaleTimeString("sv-SE", { timeZone: TZ, minute: "2-digit" });
        const unico = profsAtivos().filter(p => visP(p.id)).length === 1 ? profsAtivos().find(p => visP(p.id)).id : null;
        const cols = defs.map(df => {
          const d = df.d, evs = layoutDay(cons.filter(c => c.data === d && (!df.p || c.profissionalId === df.p.id))), vistos = {};
          const blLista = [], grB = {};
          C.blq.filter(b => df.p ? b.profissional_id === df.p.id : (visP(b.profissional_id) && profAtivo(b.profissional_id))).forEach(b => {
            const r = blqDia(b, d); if (!r) return;
            if (df.p) { blLista.push({ b, r, n: 1 }); return; }
            const key = r.a + "|" + r.b + "|" + (b.comentario || ""); if (grB[key]) { grB[key].n++; return; } grB[key] = { b, r, n: 1 }; blLista.push(grB[key]);
          });
          // bloqueio com atendimento no mesmo horário: o cartão encolhe e o motivo aparece numa tarja à direita
          const toca = (r, ini, fim) => r.a < fim && ini < r.b, raias = [];
          const coberto = blLista.filter(({ r }) => evs.some(e => toca(r, toMin(e.hora), toMin(e.hora) + (e.duracao || 60)))).sort((x, y) => x.r.a - y.r.a);
          coberto.forEach(it => { let l = 0; while (raias[l] !== undefined && raias[l] > it.r.a) l++; raias[l] = it.r.b; it.raia = l; });
          const fina = mobile && C.mv === "sem", tarja = fina ? 6 : 20, nr = Math.min(raias.length, fina ? 1 : 3), sobra = nr * tarja;
          const blHtml = blLista.map(({ b, r, n, raia }) => {
            const a0 = Math.max(r.a, HSTART * 60), z0 = Math.min(r.b, HEND * 60); if (z0 <= a0) return "";
            const faixa = (r.a === 0 && r.b === 1440) ? "Dia todo" : (fromMin(r.a) + " - " + fromMin(r.b));
            const rot = (ehProf() && b.criado_por !== S.perfil.id) ? "Horário bloqueado" : ((b.comentario || "Bloqueio") + (!df.p ? (n > 1 ? " · " + n + " agendas" : " · " + nomeC(proNome(b.profissional_id))) : ""));
            const pos = "top:" + ((a0 - HSTART * 60) / 60 * HH) + "px;height:" + Math.max(22, (z0 - a0) / 60 * HH - 2) + "px", sob = raia !== undefined;
            return '<div class="bl' + (sob ? " coberto" : "") + '" data-act="blq" data-id="' + esc(b.id) + '" style="' + pos + '" title="' + esc(rot) + '"><span class="blh">🔒 ' + faixa + "</span><b>" + esc(rot) + "</b></div>" +
              (sob ? '<div class="bltag" data-act="blq" data-id="' + esc(b.id) + '" style="' + pos + ";right:" + ((raia % nr) * tarja + 1) + "px;width:" + (tarja - 1) + 'px" title="' + esc(faixa + " · " + rot) + '"><span>🔒 ' + esc(rot) + "</span></div>" : "");
          }).join("");
          const larg = (ini, fim, pct) => coberto.some(({ r }) => toca(r, ini, fim)) ? "(100% - " + sobra + "px) * " + pct / 100 : pct + "%";
          const evHtml = evs.map(e => {
            if (C.view === "semana" && e._n >= 4) { if (vistos[e._cs]) return ""; vistos[e._cs] = 1; const grp = evs.filter(x => x._cs === e._cs).sort((x, y) => toMin(x.hora) - toMin(y.hora)), nomes = [...new Set(grp.map(x => String(proNome(x.profissionalId)).split(" ")[0]))]; return '<div class="ev many" data-act="goday" data-d="' + d + '" style="--c:var(--accent);top:' + ((e._cs - HSTART * 60) / 60 * HH) + "px;height:" + Math.max(58, (e._ce - e._cs) / 60 * HH - 2) + 'px;left:1px;width:calc(' + larg(e._cs, e._ce, 100) + ' - 3px)" title="' + esc(grp.map(x => x.hora + " · " + proNome(x.profissionalId) + " · " + x.pacienteNome).join("\n")) + '"><b class="evn">' + e._cn + ' atendimentos</b><span class="evm" style="max-height:none"><span>' + esc(nomes.join(", ")) + '</span></span><span class="evm" style="max-height:none;font-weight:700"><span>clique: ver por profissional</span></span></div>'; }
            const s = toMin(e.hora), top = (s - HSTART * 60) / 60 * HH, hgt = Math.max(26, e.duracao / 60 * HH - 2), w = 100 / e._n, left = e._lane * w, fim = fromMin(s + e.duracao), pb = pagBadge(e), nome = e.pacienteNome;
            const pay = (e.valor > 0 && !CANC(e.status) && e.status !== "faltou" && gestao) ? '<i class="pay' + pb.cls + '">' + pb.txt + "</i>" : "";
            const nm2 = (e._n >= 3 || (mobile && C.mv === "sem")) ? String(nome).split(" ")[0] : nome, dim = (cqn && norm(nome).indexOf(cqn) === -1); let inner;
            if (hgt < 34) inner = '<b class="evn">' + esc(nm2) + "</b>";
            else if (hgt < 52) inner = '<b class="evn"><small>' + esc(e.hora) + "</small>" + esc(nm2) + "</b>";
            else inner = '<div class="evt"><span>' + (e._n >= 2 ? esc(e.hora) : esc(e.hora) + " - " + esc(fim)) + "</span>" + (e._n >= 3 ? "" : '<span class="evi">' + (e.obs ? "📝 " : "") + statusIcone(e.status) + "</span>") + '</div><b class="evn">' + esc(nm2) + '</b><span class="evm">' + (hgt >= 50 ? "<span>" + esc(e.servico) + "</span>" : "") + (e.pacoteNum ? "<span>Pacote #" + e.pacoteNum + " " + (pkDe(e) ? pkValHtml(pkDe(e).valor) : "") + (pkDe(e) && pkDe(e).pos[e.id] ? " sessão " + pkDe(e).pos[e.id] + "/" + pkDe(e).total : "") + "</span>" : "") + pay + "</span>";
            return '<div class="ev c' + (empDoCons(e) === "Atlas" ? "A" : "E") + ' ' + (CANC(e.status) ? "cancelada" : esc(e.status)) + (hgt < 34 ? " one" : "") + (e._n > 1 ? " nar" : "") + (dim ? " dim" : "") + (pendente(e) ? " pend" : "") + '"' + ((gestao || ehProf()) && !mobile ? ' draggable="true"' : "") + ' data-act="cons" data-id="' + esc(e.id) + '" style="--c:' + corProf(e.profissionalId) + ";top:" + top + "px;height:" + hgt + "px;left:calc(" + larg(e._cs, e._ce, left) + " + 1px);width:calc(" + larg(e._cs, e._ce, w) + ' - 3px)" title="' + esc(e.hora + " · " + nome + " · " + e.servico + " · " + proNome(e.profissionalId) + " · " + (STATUS[e.status] || "")) + '">' + emk(e) + (e.modalidade === "online" ? '<i class="onl" title="Atendimento online">💻</i>' : "") + inner + "</div>";
          }).join("");
          const line = (d === hoje && nowMin >= HSTART * 60 && nowMin < HEND * 60) ? '<div class="nowline" style="top:' + ((nowMin - HSTART * 60) / 60 * HH) + 'px"></div>' : "";
          return '<div class="col' + (d === hoje ? " today" : "") + '" data-act="slot" data-d="' + d + '"' + (df.p ? ' data-p="' + esc(df.p.id) + '"' : "") + ' style="height:' + total + 'px">' + blHtml + evHtml + line + "</div>";
        }).join("");
        corpo = '<div class="calwrap' + (mobile ? " mv-" + C.mv : "") + '" id="calwrap"><div class="cal" style="min-width:' + (gw + n * minc) + 'px">' + head + '<div class="calbody" style="grid-template-columns:' + grid + '">' + gutter + cols + "</div></div></div>";
      }
    }
    return '<div class="agwrap">' + side + '<div class="agmain">' + tb + strip + aviso + corpo + "</div></div>";
  }
  function pinta() {
    const raiz = $("calroot"); if (!raiz) return;
    const f = document.activeElement, kid = f && f.id === "cqIn" ? f.selectionStart : null, cw = $("calwrap"), sc = cw ? { t: cw.scrollTop, l: cw.scrollLeft } : null;
    const lado = raiz.querySelector(".agside"), ls = lado ? lado.scrollTop : 0, aq = $("agQ") ? $("agQ").value : "";
    raiz.innerHTML = html(); C.pintado = assinatura();
    if (ls && raiz.querySelector(".agside")) raiz.querySelector(".agside").scrollTop = ls;
    if (aq && $("agQ")) { $("agQ").value = aq; $("agQ").dispatchEvent(new Event("input", { bubbles: true })); }
    if (kid !== null && $("cqIn")) { $("cqIn").focus(); try { $("cqIn").setSelectionRange(kid, kid); } catch (e) {} }
    const w = $("calwrap"); if (w) { if (sc) { w.scrollTop = sc.t; w.scrollLeft = sc.l; } else w.scrollTop = Math.max(0, (8 - HSTART) * C.hh - 10); }
  }
  const assinatura = () => JSON.stringify([C.cons, C.blq, C.pk]);
  // A tela se atualiza sozinha, para o que foi marcado em outro computador aparecer sem recarregar a página
  async function atualiza() {
    const ocupado = () => { const f = document.activeElement; return !$("calroot") || document.hidden || !C.range || C.busy || C.modal || arrasta || document.body.classList.contains("drawer-open") || (f && f.id !== "cqIn" && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)); };
    if (ocupado()) return;
    try { await carrega(true); } catch (e) { return; }
    if (assinatura() !== C.pintado && !ocupado()) pinta();
  }
  async function recarrega(force) { try { await carrega(force); } catch (e) { toast(e.message, true); } pinta(); }

  // ---------- janela lateral (consulta) ----------
  function drawer(titulo, corpo, rodape) {
    $("drtitle").textContent = titulo; $("drbody").innerHTML = corpo; $("drfoot").innerHTML = rodape || "";
    $("drw").classList.add("open"); $("dscrim").classList.add("open"); document.body.classList.add("drawer-open");
  }
  function fecha() { $("drw").classList.remove("open"); $("dscrim").classList.remove("open"); document.body.classList.remove("drawer-open"); C.modal = null; }
  const val = id => { const e = $(id); return e ? e.value.trim() : ""; };
  const opt = (v, l, sel) => '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + ">" + esc(l) + "</option>";
  const payRow = x => { x = x || {}; return '<div class="prow" data-pid="' + esc(x.id || "") + '" data-orig="' + esc(x.data || "") + '"><input class="pv" type="number" step="0.01" value="' + esc(x.valor == null ? "" : x.valor) + '" aria-label="Valor"><select class="pf" aria-label="Forma"><option value="">Forma…</option>' + Object.entries(FORMAS).map(([k, t]) => opt(k, t, x.forma === k)).join("") + '</select><input class="pd" type="date" value="' + esc(x.data || hojeISO()) + '"><button type="button" class="xbtn" data-act="paydel" aria-label="Remover">✕</button><input class="pc" type="text" inputmode="numeric" placeholder="CV do comprovante do cartão" aria-label="CV do comprovante" value="' + esc(x.cv || "") + '"' + (ehCartao(x.forma) ? "" : " hidden") + ' style="grid-column:1/-1"></div>'; };
  const readPays = () => Array.from(document.querySelectorAll("#payBox .prow")).map(r => ({ id: r.dataset.pid || null, orig: r.dataset.orig || "", valor: Number(r.querySelector(".pv").value) || 0, forma: r.querySelector(".pf").value, data: r.querySelector(".pd").value || hojeISO(), cv: ehCartao(r.querySelector(".pf").value) ? soCV(r.querySelector(".pc").value) : null }));
  // pacote escolhido na janela (enquanto a lista carrega, vale o da consulta)
  const pkSel = () => { const e = $("fPac"), id = e && e.options.length > 1 ? e.value : (C.modal && C.modal.pac); return (id && C.pk && C.pk[id]) || null; };
  function updPaySum() { const el = $("paySum"); if (!el) return; const pc = pkSel();
    if (pc) { const falta = Math.round((pc.valor - pc.pago - readPays().filter(x => !x.id).reduce((a, x) => a + x.valor, 0)) * 100) / 100; el.textContent = "Pacote #" + pc.numero + ": já pago " + brl(pc.pago) + " de " + brl(pc.valor) + (falta > 0 ? " · falta " + brl(falta) : " · quitado, não lance de novo"); return; }
    const v = Number(val("fValor")) || 0, t = readPays().reduce((a, x) => a + x.valor, 0), sd = Math.round((v - t) * 100) / 100; el.textContent = v <= 0 ? "Sem valor a cobrar." : (t <= 0 ? "Nada recebido. Saldo " + brl(v) + "." : "Recebido " + brl(t) + " de " + brl(v) + (sd > 0 ? " · saldo " + brl(sd) : (sd < 0 ? " · " + brl(-sd) + " a mais" : " · quitado"))); }
  function conflito(selfId, pro, dd, hora, dur) {
    if (!pro || !dd || !hora) return null; const ini = toMin(hora), fim = ini + (Number(dur) || 60);
    const ign = (C.modal && C.modal.id === selfId && C.proxIds && $("fProx") && $("fProx").checked) ? C.proxIds : null;
    return C.cons.find(c => c.id !== selfId && !(ign && ign.has(c.id)) && c.profissionalId === pro && c.data === dd && !CANC(c.status) && toMin(c.hora) < fim && ini < toMin(c.hora) + c.duracao) || null;
  }
  function aviso() {
    const el = $("fConf"); if (!el || !C.modal) return; const st = val("fSt") || "agendada", c = CANC(st) ? null : conflito(C.modal.id, val("fPro"), val("fData"), val("fHora"), val("fDur"));
    const bk = (!c && !CANC(st)) ? C.blq.find(b => b.profissional_id === val("fPro") && blqDiaHora(b, val("fData"), val("fHora"), val("fDur"))) : null;
    el.hidden = !(c || bk);
    if (c) { el.textContent = proNome(val("fPro")) + " já atende " + c.pacienteNome + " das " + c.hora + " às " + fromMin(toMin(c.hora) + c.duracao) + ". Só um paciente por horário: escolha outro horário."; el.style.background = "var(--late-soft)"; el.style.color = "var(--late)"; }
    else if (bk) { el.textContent = "Horário bloqueado" + (bk.comentario ? ": " + bk.comentario : "") + ". Dá para agendar mesmo assim."; el.style.background = "var(--warn-soft)"; el.style.color = "var(--warn)"; }
  }
  function blqDiaHora(b, d, hora, dur) { const r = blqDia(b, d); if (!r || !hora) return false; const ini = toMin(hora), fim = ini + (Number(dur) || 60); return r.a < fim && ini < r.b; }
  const limpaNome = n => String(n || "").replace(/\s*R\$\s*\d+/, "");
  async function fillPacotes(pid, sel) {
    const el = $("fPac"); if (!el) return;
    if (!C.modelos) { try { C.modelos = await ok(sb.from("pacote_modelos").select("*").eq("ativo", true).order("ordem")); } catch (e) { C.modelos = []; } }
    let pcs = []; if (pid) pcs = await ok(sb.from("pacotes").select("id,numero,tipo,sessoes_total,valor").eq("paciente_id", pid).order("numero", { ascending: false }));
    const grpPac = pcs.length ? '<optgroup label="Pacotes já contratados pelo paciente">' + pcs.map(p => opt(p.id, pkReais(p.valor) + " — #" + p.numero + " " + (p.tipo || "") + " (" + p.sessoes_total + " sessões)", p.id === sel)).join("") + "</optgroup>" : "";
    const grpNovo = (C.modelos || []).length ? '<optgroup label="Vender novo pacote (escolha pelo valor)">' + C.modelos.map(m => opt("novo:" + m.id, pkReais(m.valor) + " — " + limpaNome(m.nome) + " · NOVO")).join("") + "</optgroup>" : "";
    el.innerHTML = opt("", "— sem pacote —", !sel) + grpPac + grpNovo;
    if (sel) el.value = sel;
  }
  async function abreCons(id, preset) {
    const c = id ? C.cons.find(x => x.id === id) : null; preset = preset || {}; const gestao = ehGestao(), prof = ehProf();
    if (!id && !gestao && !prof) return;
    const defPro = c ? c.profissionalId : (preset.pro || profsAtivos().filter(p => visP(p.id))[0]?.id || profsAtivos()[0]?.id);
    const d = { profissionalId: defPro, pacienteId: c ? c.pacienteId : (preset.pid || ""), pacienteNome: c ? c.pacienteNome : (preset.nome || ""), data: c ? c.data : (preset.data || hojeISO()), hora: c ? c.hora : (preset.hora || "08:00"), duracao: c ? c.duracao : 60, servicoId: c ? c.servicoId : "", servico: c ? c.servico : "", valor: c ? c.valor : 0, status: c ? c.status : "agendada", pags: c ? c.pagamentos : [], obs: c ? c.obs : "", modalidade: c ? (c.modalidade || "presencial") : "presencial" };
    C.modal = { id: id || null, pid: d.pacienteId, emp: c ? c.empresaId : null, pac: c ? c.pacoteId : null };
    const pro0 = S.profs.find(p => p.id === d.profissionalId) || { id: d.profissionalId, nome: "Profissional" }, vv = Number(d.valor) || 0, tot = d.pags.reduce((a, x) => a + x.valor, 0), pkc = c && pkDe(c), pst = pkc ? (pkc.pago >= pkc.valor ? "Paga (pacote)" : (pkc.pago > 0 ? "Pacote pago em parte" : "Pacote não pago")) : (vv <= 0 ? "Sem valor" : (tot >= vv ? "Paga" : (tot > 0 ? "Pagamento parcial" : "Não paga")));
    const bloqPac = (prof && c) ? " disabled" : "", bloqPro = prof ? " disabled" : "", bloq = "";
    const servs = S.servs.filter(s => s.ativo);
    const body = (c ? '<div class="fbanner ' + (empDoCons(c) === "Atlas" ? "a" : "e") + '">PACIENTE ' + (empDoCons(c) === "Atlas" ? "DA ATLAS" : "DA ESSÊNCIA") + "</div>" : "") + (c ? '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="chip ' + (STCHIP[d.status] || "") + '">' + esc(STATUS[d.status]) + "</span>" + (gestao ? '<span class="chip ' + (pst.indexOf("Paga") === 0 && pst !== "Pagamento parcial" ? "ok" : (pst === "Sem valor" ? "" : "warn")) + '">' + pst + "</span>" : "") + '<span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px">' + avatar(pro0) + esc(pro0.nome) + "</span></div>" : "") +
      '<div class="sect"><h3>Paciente</h3><div class="field"><label for="fPacQ">Nome</label><input id="fPacQ" type="text" autocomplete="off" placeholder="Buscar paciente" value="' + esc(d.pacienteNome) + '"' + bloqPac + '><div class="sug" id="sug" hidden></div></div>' + (c && d.pacienteId ? '<div><a class="btn btn-ghost btn-sm" href="#/paciente/' + esc(d.pacienteId) + (prof ? "?t=prontuario" : "") + '">Ver ficha e prontuário</a></div>' : "") + "</div>" +
      '<div class="sect"><h3>Detalhes da consulta</h3>' + (c && prof && d.status === "agendada" ? '<div><button class="btn btn-ghost btn-sm" data-act="quick" data-s="confirmada">Confirmar</button></div>' : "") + (c && !prof ? '<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" data-act="quick" data-s="confirmada">Confirmar</button><button class="btn btn-ghost btn-sm" data-act="quick" data-s="realizada">Marcar realizada</button><button class="btn btn-ghost btn-sm" data-act="quick" data-s="faltou">Faltou</button><button class="btn btn-ghost btn-sm" data-act="quick" data-s="cancelada_paciente">Cancelou</button><button class="btn btn-ghost btn-sm" data-act="quick" data-s="cancelada_clinica">Clínica cancelou</button></div>' : "") +
      '<div class="two"><div class="field"><label for="fPro">Profissional</label><select id="fPro"' + bloqPro + ">" + S.profs.filter(p => p.ativo).map(p => opt(p.id, p.nome, p.id === d.profissionalId)).join("") + '</select></div><div class="field"><label for="fSt">Situação</label><select id="fSt"' + (prof ? " disabled" : "") + ">" + Object.entries(STATUS).map(([k, t]) => opt(k, t, d.status === k)).join("") + "</select></div></div>" + (prof ? '<div class="note">Você pode só confirmar. Presença, falta e cancelamento são marcados pela recepção.</div>' : "") +
      '<div class="three"><div class="field"><label for="fData">Data</label><input id="fData" type="date" value="' + esc(d.data) + '"' + bloq + '></div><div class="field"><label for="fHora">Hora</label><input id="fHora" type="time" step="900" value="' + esc(d.hora) + '"' + bloq + '></div><div class="field"><label for="fDur">Duração (min)</label><input id="fDur" type="number" step="5" min="5" value="' + esc(d.duracao) + '"' + bloq + "></div></div>" +
      '<div class="note" id="fConf" hidden style="font-weight:700"></div>' +
      '<div class="three"><div class="field"><label for="fServ">Serviço</label><input id="fServ" type="text" list="servList" value="' + esc(d.servico) + '"' + bloq + '></div><div class="field"><label for="fValor">Valor (R$)</label><input id="fValor" type="number" step="0.01" value="' + esc(d.valor) + '"' + bloq + '></div><div class="field"><label for="fMod">Atendimento</label><select id="fMod">' + opt("presencial", "Presencial", d.modalidade !== "online") + opt("online", "💻 Online", d.modalidade === "online") + "</select></div></div></div>" +
      (!c ? '<div class="sect"><h3>Repetir (várias sessões)</h3><div class="two"><div class="field"><label for="fRep">Frequência</label><select id="fRep"><option value="nao">Não repetir</option><option value="sem">Toda semana</option><option value="quin">A cada 2 semanas</option><option value="mes">Todo mês</option></select></div><div class="field"><label for="fRepN">Total de sessões (contando esta)</label><input id="fRepN" type="number" inputmode="numeric" min="2" max="104" value="4"></div></div><div class="note" id="fRepInfo" hidden></div></div>' : "") +
      (c ? '<div class="sect" id="proxSect" style="display:none"><label class="chk" style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" id="fProx"> <span id="fProxTxt">Aplicar as mudanças também às próximas sessões</span></label><div class="meta">Vale para as sessões ainda marcadas (agendadas ou confirmadas) deste paciente com este profissional. Se você mudar a data, as próximas andam o mesmo número de dias; se mudar a hora, o profissional, o serviço, o valor ou o tipo de atendimento, elas recebem o mesmo. Observações e pagamentos não mudam.</div></div>' : "") +
      (gestao ? '<div class="sect"><h3>Pagamento</h3><div class="field"><label for="fPac">Pacote</label><select id="fPac"><option value="">— sem pacote —</option></select></div><div id="payBox">' + d.pags.map(payRow).join("") + '</div><div id="paySum" class="meta"></div><div><button type="button" class="btn btn-ghost btn-sm" data-act="payadd">+ Registrar pagamento</button></div></div>' : "") +
      pacoteBloco(c) +
      '<div class="sect"><h3>Notas</h3><div class="field"><textarea id="fObs" placeholder="Adicionar notas">' + esc(d.obs) + "</textarea></div></div>" + (c && gestao ? '<div><button class="btn btn-danger btn-sm" data-act="delcons">Excluir consulta</button></div>' : "");
    $("servList").innerHTML = servs.map(s => '<option value="' + esc(s.nome) + '">').join("");
    drawer(c ? d.pacienteNome : "Nova consulta", body, '<button class="btn btn-ghost" data-act="closemodal">Fechar</button><button class="btn btn-primary" data-act="savecons" style="flex:1">' + (c ? "Salvar" : "Agendar") + "</button>");
    if (gestao) { fillPacotes(d.pacienteId, c ? c.pacoteId : "").then(() => { const e = $("fPac"); if (e) e.addEventListener("change", updPaySum); updPaySum(); }).catch(() => {}); updPaySum(); }
    aviso();
    C.proxIds = new Set(); C.proxLista = [];
    if (c) sb.from("agendamentos").select("id,inicio").eq("paciente_id", c.pacienteId).eq("profissional_id", c.profissionalId).gt("inicio", new Date(toISO(c.data, c.hora)).toISOString()).in("status", ["agendada", "confirmada"]).order("inicio").limit(300).then(r => { if (!C.modal || C.modal.id !== c.id) return; C.proxLista = r.data || []; C.proxIds = new Set(C.proxLista.map(x => x.id)); const n = C.proxIds.size, sx = $("proxSect"); if (n > 0 && $("fProx")) $("fProx").addEventListener("change", aviso); if (sx && n > 0) { sx.style.display = ""; proxTxt(); } }).catch(() => {});
    const q = $("fPacQ"), sug = $("sug"); let t;
    q.addEventListener("input", () => { C.modal.pid = ""; clearTimeout(t); t = setTimeout(async () => {
      const txt = q.value.trim(); if (txt.length < 2) { sug.hidden = true; return; }
      const { data } = await sb.rpc("buscar_pacientes", { q: termoBusca(txt), lim: 8 }); C.sugs = data || [];
      sug.innerHTML = C.sugs.map(p => '<button type="button" data-act="pickpat" data-id="' + esc(p.id) + '">' + esc(p.nome) + " " + tagEmp(p.empresa_id) + "</button>").join("") + (C.sugs.some(p => norm(p.nome) === norm(txt)) || !ehGestao() ? "" : '<button type="button" data-act="pickpat" data-id="">+ Cadastrar “' + esc(txt) + "” como novo</button>"); sug.hidden = !sug.innerHTML; }, 250); });
    $("fServ").addEventListener("change", () => { const s = servs.find(x => norm(x.nome) === norm($("fServ").value)); if (s && !c) { $("fValor").value = s.valor_padrao; if (s.duracao_min) $("fDur").value = s.duracao_min; } });
    ["fPro", "fData", "fHora", "fDur", "fSt"].forEach(i => $(i) && $(i).addEventListener("change", aviso));
    if ($("fSt")) $("fSt").addEventListener("change", proxTxt);
    ["fValor"].forEach(i => $(i) && $(i).addEventListener("input", updPaySum));
    ["fRep", "fRepN", "fData"].forEach(i => $(i) && ($(i).addEventListener("input", infoSerie), $(i).addEventListener("change", infoSerie)));
  }
  function pacoteBloco(c) {
    const pk = c && pkDe(c); if (!pk) return "";
    const pos = pk.pos[c.id], sem = pk.semana(c.id);
    return '<div class="sect"><h3>Pacote #' + esc(pk.numero) + " · " + esc(pk.tipo || "") + " " + pkValHtml(pk.valor) + "</h3>" +
      '<div style="font-size:15px;font-weight:800">' + (pos ? "Sessão " + pos + " de " + pk.total + (sem ? " <span class=\"muted\" style=\"font-weight:600\">· semana " + sem + " do pacote</span>" : "") : (c.status === "faltou" ? "Faltou (não conta como sessão do pacote)" : "Fora da contagem")) + "</div>" +
      pkBarraHtml(pk) + '<div class="meta">' + esc(pkResumo(pk)) + "</div>" + pkSlotsHtml(pk) +
      '<div class="meta"><b>Faltam ' + pk.faltam + "</b> sessão(ões) para concluir o pacote.</div></div>";
  }
  // ---------- várias sessões de uma vez (toda semana, a cada 2 semanas, todo mês) ----------
  const FREQ = { sem: "toda semana", quin: "a cada 2 semanas", mes: "todo mês" };
  const dmy = d => d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4);
  function serieDatas(data, f, n) {
    const out = [data];
    for (let i = 1; i < n; i++) {
      if (f === "sem") out.push(addDias(data, 7 * i)); else if (f === "quin") out.push(addDias(data, 14 * i));
      else { const m0 = +data.slice(5, 7) - 1 + i, ano = +data.slice(0, 4) + Math.floor(m0 / 12), mes = ((m0 % 12) + 12) % 12, ult = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate(); out.push(ano + "-" + pad(mes + 1) + "-" + pad(Math.min(+data.slice(8, 10), ult))); }
    }
    return out;
  }
  function serieCfg() { const f = val("fRep"); if (!f || f === "nao") return null; const n = Math.max(2, Math.min(104, parseInt(val("fRepN"), 10) || 2)); return { f, n }; }
  function infoSerie() {
    const el = $("fRepInfo"); if (!el) return; const s = serieCfg();
    if (!s || !val("fData")) { el.hidden = true; return; }
    const ds = serieDatas(val("fData"), s.f, s.n); el.hidden = false; el.textContent = s.n + " sessões, " + FREQ[s.f] + ", às " + (val("fHora") || "") + ": de " + dmy(ds[0]) + " até " + dmy(ds[ds.length - 1]) + ". Datas com conflito de horário são puladas.";
  }
  async function checaSerie(pro, ds, hora, dur) {
    const a = new Date(new Date(toISO(ds[0], hora)).getTime() - 864e5).toISOString(), b = new Date(new Date(toISO(ds[ds.length - 1], hora)).getTime() + 2 * 864e5).toISOString();
    const [ags, bls] = await Promise.all([ok(sb.from("agendamentos").select("inicio,fim,status").eq("profissional_id", pro).gte("inicio", a).lt("inicio", b).limit(3000)), ok(sb.from("bloqueios").select("inicio,fim").eq("profissional_id", pro).lt("inicio", b).gt("fim", a).limit(3000))]);
    const d0 = Number(dur) || 60, livres = [], conf = [];
    ds.forEach(d => { const i = new Date(toISO(d, hora)), f = new Date(i.getTime() + d0 * 60000); const bate = ags.some(x => !CANC(x.status) && new Date(x.inicio) < f && new Date(x.fim) > i) || bls.some(x => new Date(x.inicio) < f && new Date(x.fim) > i); (bate ? conf : livres).push(d); });
    return { livres, conf };
  }
  async function planejaSerie(pro, sc, cap) {
    const n = (cap > 0 && sc.n > cap) ? cap : sc.n, d1 = val("fData"), ds = serieDatas(d1, sc.f, n), r = await checaSerie(pro, ds, val("fHora"), val("fDur"));
    const extra = r.livres.filter(x => x !== d1), conf = r.conf.filter(x => x !== d1);
    const txt = "Criar " + (extra.length + 1) + " sessões (" + FREQ[sc.f] + "), de " + dmy(ds[0]) + " a " + dmy(ds[ds.length - 1]) + "?" + (conf.length ? "\n\nDatas com conflito de horário (serão puladas): " + conf.map(x => x.slice(8, 10) + "/" + x.slice(5, 7)).join(", ") : "") + (n < sc.n ? "\n\n(Limitado às " + n + " sessões do pacote.)" : "");
    if (!confirm(txt)) return null;
    return { extra, puladas: conf.length };
  }
  async function criaSerie(baseRow, datas, hora, dur) {
    const rows = datas.map(d => { const i = new Date(toISO(d, hora)), f = new Date(i.getTime() + (Number(dur) || 60) * 60000); return Object.assign({}, baseRow, { inicio: i.toISOString(), fim: f.toISOString(), status: "agendada" }); });
    let n = 0, falhas = 0;
    for (let k = 0; k < rows.length; k += 40) { const ch = rows.slice(k, k + 40), r = await sb.from("agendamentos").insert(ch); if (!r.error) { n += ch.length; continue; } for (const row of ch) { const r2 = await sb.from("agendamentos").insert(row); if (r2.error) falhas++; else n++; } }
    return " " + n + " sessão(ões) futura(s) criada(s)" + (falhas ? "; " + falhas + " não puderam ser criadas" : "") + ".";
  }
  // ---------- alterar também as próximas sessões ----------
  // Monta as alterações de cada sessão futura a partir do que mudou na consulta editada (função pura, sem banco)
  function planejaProximas(c0, nv, alvos) {
    const dias = Math.round((new Date(nv.data + "T12:00:00-04:00") - new Date(c0.data + "T12:00:00-04:00")) / 864e5);
    const mudou = { hora: nv.hora !== c0.hora, dur: Number(nv.dur) !== Number(c0.duracao), pro: nv.pro !== c0.profissionalId, serv: (nv.servId || "") !== (c0.servicoId || ""), valor: Number(nv.valor) !== Number(c0.valor), mod: nv.mod !== (c0.modalidade || "presencial") };
    const alguma = dias !== 0 || Object.values(mudou).some(Boolean);
    const ups = alvos.map(a => {
      const dia = addDias(diaDe(a.inicio), dias), hora = mudou.hora ? nv.hora : hhmm(a.inicio), dur = mudou.dur ? Number(nv.dur) : Math.round((new Date(a.fim) - new Date(a.inicio)) / 60000);
      const ini = new Date(toISO(dia, hora)), fim = new Date(ini.getTime() + dur * 60000), u = { inicio: ini.toISOString(), fim: fim.toISOString() };
      if (mudou.pro) u.profissional_id = nv.pro; if (mudou.serv) u.servico_id = nv.servId || null; if (mudou.valor) u.valor = Number(nv.valor) || 0; if (mudou.mod) u.modalidade = nv.mod;
      return { id: a.id, u, rot: fmtData(u.inicio) + " " + hhmm(u.inicio) };
    });
    return { alguma, mudou, dias, ups };
  }
  // Grava a consulta editada junto com as próximas, numa ordem que nunca bate no "Horário já ocupado" do banco
  // (ex.: empurrar a sessão de segunda para a outra segunda, que ainda está no lugar antigo).
  async function aplicaEmOrdem(lista, subir) {
    lista.sort((x, y) => subir ? (x.old < y.old ? 1 : -1) : (x.old < y.old ? -1 : 1));
    let pend = lista;
    while (pend.length) {
      const falhou = []; let erro = null;
      for (const x of pend) { const r = await sb.from("agendamentos").update(x.u).eq("id", x.id); if (r.error) { if (/ocupado|sem_choque|overlap|exclusion|conflicting/i.test(r.error.message)) { falhou.push(x); erro = r.error; } else throw new Error(r.error.message); } }
      if (falhou.length === pend.length) throw new Error("Horário já ocupado para este profissional." + (falhou.length < lista.length ? " Algumas sessões já foram alteradas; confira a agenda." : ""));
      pend = falhou;
    }
  }
  async function salvaMaisProximas(c0, nv, mainUpd) {
    const t0 = new Date(toISO(c0.data, c0.hora)).toISOString();
    const alvos = await ok(sb.from("agendamentos").select("id,inicio,fim,status").eq("paciente_id", c0.pacienteId).eq("profissional_id", c0.profissionalId).gt("inicio", t0).in("status", ["agendada", "confirmada"]).order("inicio").limit(300));
    const pl = alvos.length ? planejaProximas(c0, nv, alvos) : null;
    if (!pl || !pl.alguma) { await ok(sb.from("agendamentos").update(mainUpd).eq("id", c0.id)); return ""; }
    // conflitos: outras consultas do profissional de destino nos novos horários
    const pro = pl.mudou.pro ? nv.pro : c0.profissionalId, ids = new Set(alvos.map(a => a.id)); ids.add(c0.id);
    const todos = pl.ups.map(x => x.u).concat([mainUpd]);
    const ini = todos.map(u => u.inicio).sort()[0], fim = todos.map(u => u.fim).sort().slice(-1)[0];
    const outras = (await ok(sb.from("agendamentos").select("id,inicio,fim").eq("profissional_id", pro).not("status", "in", "(cancelada_paciente,cancelada_clinica)").lt("inicio", fim).gt("fim", ini).limit(2000))).filter(o => !ids.has(o.id));
    const choqueU = u => outras.some(o => new Date(o.inicio) < new Date(u.fim) && new Date(u.inicio) < new Date(o.fim));
    if (!CANC(mainUpd.status) && choqueU(mainUpd)) throw new Error("Horário já ocupado para este profissional.");
    // sessão pulada continua no lugar antigo e passa a bloquear as vizinhas: repete até estabilizar
    const velho = {}; alvos.forEach(a => { velho[a.id] = a; });
    const choques = pl.ups.filter(x => choqueU(x.u)), pula = new Set(choques.map(x => x.id));
    for (let mudou = !pl.mudou.pro; mudou;) { // (se o profissional muda, a sessão pulada não ocupa o horário do destino)
      mudou = false;
      for (const x of pl.ups) {
        if (pula.has(x.id)) continue;
        if ([...pula].some(id => new Date(velho[id].inicio) < new Date(x.u.fim) && new Date(x.u.inicio) < new Date(velho[id].fim))) { pula.add(x.id); mudou = true; }
      }
    }
    if (!CANC(mainUpd.status) && !pl.mudou.pro && [...pula].some(id => new Date(velho[id].inicio) < new Date(mainUpd.fim) && new Date(mainUpd.inicio) < new Date(velho[id].fim))) throw new Error("Não foi possível mover as sessões: " + (choques.length ? "o horário de " + choques.slice(0, 3).map(x => x.rot).join(", ") + (choques.length > 3 ? "…" : "") + " já está ocupado por outro atendimento e as sessões não podem passar umas por cima das outras. " : "") + "Nenhuma sessão foi alterada.");
    const bons = pl.ups.filter(x => !pula.has(x.id)), ruins = pl.ups.filter(x => pula.has(x.id));
    if (ruins.length && !confirm(ruins.length + " das próximas sessões ficariam em horário já ocupado (" + ruins.slice(0, 5).map(x => x.rot).join(", ") + (ruins.length > 5 ? "…" : "") + "). Elas NÃO serão alteradas. Alterar as outras " + bons.length + "?")) throw new Error("Nenhuma sessão foi alterada.");
    const lista = [{ id: c0.id, u: mainUpd, old: t0 }].concat(bons.map(x => ({ id: x.id, u: x.u, old: velho[x.id].inicio })));
    await aplicaEmOrdem(lista, mainUpd.inicio > t0);
    return bons.length ? " Também alterei as próximas " + bons.length + " " + (bons.length === 1 ? "sessão" : "sessões") + (ruins.length ? " (" + ruins.length + (ruins.length === 1 ? " ficou como estava" : " ficaram como estavam") + ", por choque de horário)." : ".") : "";
  }
  window.CAL_planejaProximas = planejaProximas;
  // ---------- cancelar também as próximas sessões ----------
  const nSess = n => n + " " + (n === 1 ? "sessão marcada" : "sessões marcadas");
  function proxTxt() {
    const n = (C.proxLista || []).length, el = $("fProxTxt"); if (!el || !n) return;
    el.textContent = CANC(val("fSt")) ? "Cancelar também as próximas " + nSess(n) : "Aplicar as mudanças também às próximas " + nSess(n);
  }
  // Pergunta ANTES de gravar qualquer coisa: cancelar só esta consulta ou esta e as próximas marcadas
  function decideCancProx(st) {
    const L = C.proxLista || []; if (!CANC(st) || !C.modal || !C.modal.id || !L.length) return false;
    if ($("fProx") && $("fProx").checked) return true;
    return confirm("Esta consulta será cancelada.\n\nCancelar também as próximas " + nSess(L.length) + " deste paciente com este profissional (de " + fmtData(L[0].inicio) + " até " + fmtData(L[L.length - 1].inicio) + ")?\n\nOK = cancelar esta e as próximas\nCancelar = cancelar só esta");
  }
  // Reagendamento: se a data mudou e há próximas sessões, pergunta se elas acompanham (mesmo intervalo, mesmo dia da semana e horário)
  function decideReagProx(c0, st, pro) {
    const L = C.proxLista || [], d = val("fData"), hr = val("fHora");
    if (!c0 || CANC(st) || !L.length || !d || d === c0.data || (pro && pro !== c0.profissionalId)) return false;
    if ($("fProx") && $("fProx").checked) return false; // já vai pelo "aplicar às próximas"
    const dias = Math.round((new Date(d + "T12:00:00-04:00") - new Date(c0.data + "T12:00:00-04:00")) / 864e5);
    const nova = x => fmtData(toISO(addDias(diaDe(x.inicio), dias), hr || hhmm(x.inicio))).slice(0, 5) + " " + (hr || hhmm(x.inicio));
    const ex = L.slice(0, 3).map(x => "  " + fmtData(x.inicio).slice(0, 5) + " " + hhmm(x.inicio) + " → " + nova(x)).join("\n") + (L.length > 3 ? "\n  …" : "");
    return confirm("Esta consulta vai passar de " + fmtData(toISO(c0.data, c0.hora)).slice(0, 5) + " para " + fmtData(toISO(d, hr)).slice(0, 5) + " (" + diaSemana(d).split(",")[0] + ").\n\nReajustar também as próximas " + nSess(L.length) + " para manter o mesmo intervalo entre elas a partir da nova data?\n\n" + ex + "\n\nOK = reajustar esta e as próximas\nCancelar = mudar só esta");
  }
  const nvReag = c0 => ({ data: val("fData"), hora: val("fHora"), dur: c0.duracao, pro: c0.profissionalId, servId: c0.servicoId || "", valor: c0.valor, mod: c0.modalidade || "presencial" });
  async function cancelaProximas(st) {
    const L = C.proxLista || [], ids = L.map(x => x.id); let n = 0;
    for (let k = 0; k < ids.length; k += 100) { const ch = ids.slice(k, k + 100); await ok(sb.from("agendamentos").update({ status: st }).in("id", ch).in("status", ["agendada", "confirmada"])); n += ch.length; }
    return n ? " Também cancelei as próximas " + n + " " + (n === 1 ? "sessão" : "sessões") + " (até " + fmtData(L[L.length - 1].inicio) + ")." : "";
  }
  async function salvaCons(statusOverride) {
    const M = C.modal; if (!M) return;
    let msgF = "";
    if (ehProf()) { // profissional agenda e remarca apenas os próprios pacientes, na própria agenda
      const c0s = M.id ? C.cons.find(x => x.id === M.id) : null, atual = c0s ? c0s.status : "agendada";
      const st0 = statusOverride === "confirmada" && atual === "agendada" ? "confirmada" : atual;
      if (!val("fData") || !val("fHora")) return toast("Informe a data e a hora.", true);
      if (!CANC(st0)) { const cf0 = conflito(M.id, S.perfil.profissional_id, val("fData"), val("fHora"), val("fDur")); if (cf0) { aviso(); return toast("Você já tem um paciente nesse horário.", true); } }
      const s0 = S.servs.find(x => norm(x.nome) === norm(val("fServ"))), ini0 = new Date(toISO(val("fData"), val("fHora"))), fim0 = new Date(ini0.getTime() + (Number(val("fDur")) || 60) * 60000);
      const base = { servico_id: s0 ? s0.id : null, inicio: ini0.toISOString(), fim: fim0.toISOString(), status: st0, valor: Number(val("fValor")) || 0, comentario: val("fObs") || null, modalidade: val("fMod") || "presencial" };
      if (M.id) {
        if (st0 === atual) delete base.status; // não reescreve a situação que a recepção marcou
        const c0p = C.cons.find(x => x.id === M.id), cancP = decideCancProx(st0), reagP = decideReagProx(c0p, st0);
        if (CANC(st0)) { await ok(sb.from("agendamentos").update(base).eq("id", M.id)); if (cancP) msgF += await cancelaProximas(st0); }
        else if (c0p && $("fProx") && $("fProx").checked) msgF += await salvaMaisProximas(c0p, { data: val("fData"), hora: val("fHora"), dur: val("fDur"), pro: c0p.profissionalId, servId: s0 ? s0.id : "", valor: val("fValor"), mod: val("fMod") || "presencial" }, base);
        else if (reagP) msgF += await salvaMaisProximas(c0p, nvReag(c0p), base); else await ok(sb.from("agendamentos").update(base).eq("id", M.id));
      } else {
        const pid0 = M.pid; if (!pid0) return toast("Escolha um paciente da sua lista (digite o nome e clique no resultado).", true);
        const sc0 = serieCfg(); let extra0 = [];
        if (sc0) { const pl0 = await planejaSerie(S.perfil.profissional_id, sc0, 0); if (!pl0) return; extra0 = pl0.extra; }
        const linha0 = Object.assign({ empresa_id: M.emp, paciente_id: pid0, profissional_id: S.perfil.profissional_id }, base);
        await ok(sb.from("agendamentos").insert(linha0));
        if (extra0.length) msgF = await criaSerie(linha0, extra0, val("fHora"), val("fDur"));
      }
      C.anchor = val("fData"); toast("Agendamento salvo." + msgF); fecha(); return recarrega(true);
    }
    const nome = nomeLimpo(val("fPacQ")); if (!nome) return toast("Informe o paciente.", true);
    if (!val("fData") || !val("fHora")) return toast("Informe a data e a hora.", true);
    const st = statusOverride || val("fSt") || "agendada";
    if (!CANC(st)) { const cf = conflito(M.id, val("fPro"), val("fData"), val("fHora"), val("fDur")); if (cf) { aviso(); return toast("Horário já ocupado para este profissional.", true); } }
    const pags = readPays().filter(x => x.valor > 0); if (pags.some(x => !x.forma)) return toast("Escolha a forma de cada pagamento.", true);
    if (pags.some(x => !x.id && ehCartao(x.forma) && !x.cv)) return toast("Informe o CV do comprovante do cartão.", true);
    const cancProx = decideCancProx(st), c0r = M.id ? C.cons.find(x => x.id === M.id) : null, reagProx = decideReagProx(c0r, st, val("fPro"));
    let pid = M.pid, emp = M.emp;
    if (!pid) { const ex = (C.sugs || []).find(p => norm(p.nome) === norm(nome)) || await pacienteMesmoNome(nome); if (ex) { pid = ex.id; emp = ex.empresa_id; } }
    const antigos = M.id ? C.cons.find(x => x.id === M.id).pagamentos : [], saem = new Set(antigos.filter(e => !pags.some(x => x.id === e.id)).map(e => e.id));
    const novos = pags.filter(x => !x.id).map(x => ({ valor: x.valor, nsu_cv: x.cv, pago_em: x.data + "T12:00:00-04:00" }));
    if (novos.length && !(await semDuplicado(pid, novos, saem))) return;
    if (!pid) {
      if (!confirm("Cadastrar “" + nome + "” como novo paciente?")) return;
      const emp0 = S.emp || (S.emps.find(e => e.codigo === "essencia") || {}).id; const np = await ok(sb.from("pacientes").insert({ nome, empresa_id: emp0 }).select().single()); pid = np.id; emp = np.empresa_id;
      await ok(sb.from("paciente_profissional").insert({ paciente_id: pid, profissional_id: val("fPro"), principal: true }));
    }
    if (!emp) { const r = await ok(sb.from("pacientes").select("empresa_id").eq("id", pid).single()); emp = r.empresa_id; }
    const s = S.servs.find(x => norm(x.nome) === norm(val("fServ"))), ini = new Date(toISO(val("fData"), val("fHora"))), fim = new Date(ini.getTime() + (Number(val("fDur")) || 60) * 60000);
    let extra = [], sc = !M.id ? serieCfg() : null;
    if (sc) { const mm = (val("fPac") || "").indexOf("novo:") === 0 ? (C.modelos || []).find(x => x.id === val("fPac").slice(5)) : null; const pl = await planejaSerie(val("fPro"), sc, mm ? Number(mm.sessoes_total) : 0); if (!pl) return; extra = pl.extra; }
    let pacoteId = val("fPac") || null, valorSessao = null;
    if (pacoteId && pacoteId.indexOf("novo:") === 0) {
      const m = (C.modelos || []).find(x => x.id === pacoteId.slice(5)); if (!m) return toast("Modelo de pacote não encontrado.", true);
      if (!confirm("Vender o pacote " + pkReais(m.valor) + " — " + limpaNome(m.nome) + " para " + nome + "?")) return;
      const mx = await ok(sb.from("pacotes").select("numero").order("numero", { ascending: false }).limit(1));
      const np2 = await ok(sb.from("pacotes").insert({ empresa_id: emp, paciente_id: pid, profissional_id: val("fPro"), numero: ((mx[0] || {}).numero || 0) + 1, tipo: m.tipo, sessoes_total: m.sessoes_total, valor: m.valor, valor_pago: 0, vendido_em: hojeISO() }).select("id").single());
      pacoteId = np2.id; valorSessao = Math.round(Number(m.valor) / Number(m.sessoes_total) * 100) / 100;
    }
    const row = { empresa_id: emp, paciente_id: pid, profissional_id: val("fPro"), servico_id: s ? s.id : null, pacote_id: pacoteId, inicio: ini.toISOString(), fim: fim.toISOString(), status: st, valor: (valorSessao != null && !(Number(val("fValor")) > 0)) ? valorSessao : (Number(val("fValor")) || 0), comentario: val("fObs") || null, modalidade: val("fMod") || "presencial" };
    let aid = M.id;
    const c0g = (aid && !CANC(st) && $("fProx") && $("fProx").checked) ? C.cons.find(x => x.id === aid) : null;
    if (aid && CANC(st)) { await ok(sb.from("agendamentos").update(row).eq("id", aid)); if (cancProx) msgF += await cancelaProximas(st); }
    else if (aid && c0g) msgF += await salvaMaisProximas(c0g, { data: val("fData"), hora: val("fHora"), dur: val("fDur"), pro: val("fPro"), servId: s ? s.id : "", valor: val("fValor"), mod: val("fMod") || "presencial" }, row);
    else if (aid && reagProx) msgF += await salvaMaisProximas(c0r, nvReag(c0r), row);
    else if (aid) await ok(sb.from("agendamentos").update(row).eq("id", aid)); else { const n = await ok(sb.from("agendamentos").insert(row).select("id").single()); aid = n.id; if (extra.length) msgF = await criaSerie(row, extra, val("fHora"), val("fDur")); }
    // pagamentos da sessão
    const existentes = M.id ? (C.cons.find(x => x.id === M.id).pagamentos) : [], mantidos = new Set(pags.filter(x => x.id).map(x => x.id));
    for (const e of existentes) if (!mantidos.has(e.id)) await apagaPags("id", e.id);
    for (const p of pags) {
      const base = { forma: p.forma, valor: p.valor, nsu_cv: p.cv };
      if (p.id) { const upd = Object.assign({}, base); if (p.data !== p.orig) upd.pago_em = new Date(p.data + "T12:00:00-04:00").toISOString(); await ok(sb.from("pagamentos").update(upd).eq("id", p.id)); }
      else await ok(sb.from("pagamentos").insert(Object.assign({ empresa_id: emp, paciente_id: pid, agendamento_id: aid, pacote_id: pacoteId, pago_em: new Date(p.data + "T" + (p.data === hojeISO() ? hhmm(new Date()) : "12:00") + ":00-04:00").toISOString() }, base)));
    }
    const somaNova = pags.filter(x => !x.id).reduce((a, x) => a + x.valor, 0);
    if (pacoteId && somaNova > 0) { const pc = await ok(sb.from("pacotes").select("valor_pago").eq("id", pacoteId).single()); await ok(sb.from("pacotes").update({ valor_pago: (Number(pc.valor_pago) || 0) + somaNova }).eq("id", pacoteId)); }
    C.anchor = val("fData"); toast(CANC(st) ? "Consulta cancelada: saiu do calendário e ficou registrada na ficha do paciente." + msgF : "Salvo." + msgF); fecha(); await recarrega(true);
  }
  // apaga pagamento(s) e desconta do total pago do pacote
  async function apagaPags(col, v) {
    const fora = await ok(sb.from("pagamentos").delete().eq(col, v).select("pacote_id,valor")), por = {};
    (fora || []).forEach(x => { if (x.pacote_id) por[x.pacote_id] = (por[x.pacote_id] || 0) + Number(x.valor); });
    for (const id of Object.keys(por)) {
      const pc = await ok(sb.from("pacotes").select("valor_pago").eq("id", id).single());
      const resta = (await ok(sb.from("pagamentos").select("valor").eq("pacote_id", id))).reduce((a, x) => a + Number(x.valor), 0);
      await ok(sb.from("pacotes").update({ valor_pago: Math.max(resta, (Number(pc.valor_pago) || 0) - por[id]) }).eq("id", id));
    }
  }
  async function excluiCons() { if (!C.modal || !C.modal.id) return; if (!confirm("Excluir esta consulta definitivamente? (Para só cancelar, use a situação.)")) return;
    await apagaPags("agendamento_id", C.modal.id); await ok(sb.from("agendamentos").delete().eq("id", C.modal.id)); toast("Consulta excluída."); fecha(); await recarrega(true); }

  // ---------- bloqueios ----------
  function abreBlq(id, preset) {
    preset = preset || {}; const b = id ? C.blq.find(x => x.id === id) : null; if (!ehGestao() && !ehProf()) return;
    if (ehProf() && b && b.criado_por !== S.perfil.id) return toast("Este horário foi bloqueado pela administração da clínica. Para mudar, fale com a recepção.", true);
    const ini = b ? new Date(b.inicio) : null, fim = b ? new Date(b.fim) : null;
    const corpo = '<div class="sect"><div class="field"><label>Profissional</label><select id="bPro">' + (b || ehProf() ? "" : '<option value="*">Todos os profissionais</option>') + S.profs.filter(p => p.ativo).map(p => opt(p.id, p.nome, p.id === (b ? b.profissional_id : preset.pro))).join("") + "</select></div>" +
      '<div class="three"><div class="field"><label>Data</label><input id="bData" type="date" value="' + esc(b ? diaDe(b.inicio) : (preset.data || C.anchor)) + '"></div><div class="field"><label>Início</label><input id="bIni" type="time" value="' + esc(b ? hhmm(b.inicio) : (preset.hora || "08:00")) + '"></div><div class="field"><label>Fim</label><input id="bFim" type="time" value="' + esc(b ? hhmm(b.fim) : fromMin(toMin(preset.hora || "08:00") + 60)) + '"></div></div>' +
      '<div class="two"><div class="field"><label>Até o dia (deixe vazio para um dia só)</label><input id="bAte" type="date" value="' + esc(b && b.dia_todo ? diaDe(new Date(new Date(b.fim).getTime() - 1)) : "") + '"></div>' + (b ? "" : '<label class="chk" style="display:flex;gap:8px;align-items:center;margin-top:24px"><input type="checkbox" id="bUteis"> Pular sábado e domingo</label>') + '</div><div class="meta" style="margin:-4px 0 8px">Para vários dias, escolha o primeiro em <b>Data</b> e o último em <b>Até o dia</b>. Sem “Dia todo”, o mesmo horário vale para cada dia.</div>' +
      '<label class="chk" style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" id="bDia"' + (b && b.dia_todo ? " checked" : "") + '> Dia todo</label><div class="field"><label>Motivo</label><input id="bMot" value="' + esc(b ? b.comentario : "") + '" placeholder="Reunião, almoço, férias, sublocação…"></div></div>';
    C.modal = { blq: id || null };
    drawer(b ? "Editar bloqueio" : "Bloquear horário", corpo, '<button class="btn btn-ghost" data-act="closemodal">Fechar</button>' + (b ? '<button class="btn btn-danger" data-act="delblq">Excluir</button>' : "") + '<button class="btn btn-primary" data-act="saveblq" style="flex:1">Salvar</button>');
  }
  async function salvaBlq() {
    const dia = val("bData"), t = $("bDia").checked, pro = val("bPro");
    if (!dia) return toast("Informe a data do bloqueio.", true);
    if (!t && (!val("bIni") || !val("bFim"))) return toast("Informe o horário de início e de fim.", true);
    if (!t && toMin(val("bFim")) <= toMin(val("bIni"))) return toast("O fim deve ser depois do início.", true);
    if (!pro) return toast("Escolha o profissional.", true);
    const ate = val("bAte") || dia, uteis = !!($("bUteis") && $("bUteis").checked);
    if (ate < dia) return toast("O último dia deve ser igual ou depois do primeiro.", true);
    const nDias = Math.round((new Date(ate + "T12:00:00-04:00") - new Date(dia + "T12:00:00-04:00")) / 864e5) + 1;
    if (nDias > 366) return toast("Escolha no máximo um ano de cada vez.", true);
    const ids = pro === "*" ? S.profs.filter(p => p.ativo).map(p => p.id) : [pro];
    // períodos a bloquear: dia todo contínuo = um só registro; horário fixo ou "pular fim de semana" = um registro por dia
    let spans = [];
    if (C.modal.blq) spans = [[dia, t ? ate : dia]];
    else if (t && !uteis) spans = [[dia, ate]];
    else for (let i = 0; i < nDias; i++) { const d = addDias(dia, i); if (uteis && (dowOf(d) === 0 || dowOf(d) === 6)) continue; spans.push([d, d]); }
    if (!spans.length) return toast("Nenhum dia para bloquear nesse período.", true);
    const linhas = [];
    ids.forEach(id => spans.forEach(([x, y]) => {
      const ini = new Date(toISO(x, t ? "00:00" : val("bIni"))), fim = new Date(toISO(t ? addDias(y, 1) : y, t ? "00:00" : val("bFim")));
      linhas.push({ profissional_id: id, inicio: ini.toISOString(), fim: fim.toISOString(), dia_todo: t, comentario: val("bMot") || null });
    }));
    if (linhas.some(l => isNaN(new Date(l.inicio)) || isNaN(new Date(l.fim)))) return toast("Data ou horário inválido.", true);
    try {
      if (C.modal.blq) await ok(sb.from("bloqueios").update(linhas[0]).eq("id", C.modal.blq));
      else await ok(sb.from("bloqueios").insert(linhas));
    } catch (e) { return toast("Não foi possível salvar o bloqueio: " + (e && e.message ? e.message : e), true); }
    const dias = spans.reduce((n, [x, y]) => n + Math.round((new Date(y + "T12:00:00-04:00") - new Date(x + "T12:00:00-04:00")) / 864e5) + 1, 0);
    toast("Bloqueio salvo" + (C.modal.blq ? "." : " para " + (ids.length > 1 ? ids.length + " profissionais, " : "") + dias + " dia" + (dias === 1 ? "" : "s") + "."));
    fecha(); await recarrega(true);
  }

  // ---------- lista de espera (tabela lista_espera) ----------
  async function abreEspera() {
    let L; try { L = await ok(sb.from("lista_espera").select("*").eq("atendido", false).order("criado_em")); } catch (e) { return toast("A lista de espera ainda não foi ativada no banco (falta rodar o SQL de criação).", true); }
    C.espera = L;
    const profs = S.profs.filter(p => p.ativo);
    const form = '<div class="sect"><h3>Adicionar à lista</h3><div class="field"><label for="eNome">Nome</label><input id="eNome" type="text" autocomplete="off" placeholder="Nome do paciente"></div><div class="two"><div class="field"><label for="eTel">Telefone</label><input id="eTel" type="text"></div><div class="field"><label for="ePro">Profissional</label><select id="ePro"><option value="">Qualquer um</option>' + profs.map(p => opt(p.id, p.nome, false)).join("") + '</select></div></div><div class="field"><label for="ePref">Dias e horários que servem</label><input id="ePref" type="text" placeholder="Ex.: terças e quintas à tarde"></div><div class="field"><label for="eObs">Observação</label><textarea id="eObs"></textarea></div><div><button type="button" class="btn btn-primary btn-sm" data-act="espsalvar">Adicionar</button></div></div>';
    const lista = L.length ? L.map(e => '<div class="mini" style="margin-bottom:8px"><div><b>' + esc(e.nome) + "</b>" + (e.telefone ? " · " + esc(e.telefone) : "") + '<div class="meta">' + (e.profissional_id ? esc(proNome(e.profissional_id)) : "Qualquer profissional") + (e.preferencia ? " · " + esc(e.preferencia) : "") + " · desde " + esc(fmtData(e.criado_em)) + "</div>" + (e.observacao ? '<div class="meta">📝 ' + esc(e.observacao) + "</div>" : "") + '</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="btn btn-primary btn-sm" data-act="espagendar" data-id="' + esc(e.id) + '">Agendar</button><button type="button" class="btn btn-ghost btn-sm" data-act="espok" data-id="' + esc(e.id) + '">Já atendido</button><button type="button" class="btn btn-ghost btn-sm" data-act="espdel" data-id="' + esc(e.id) + '">Excluir</button></div></div>').join("") : '<div class="empty">Ninguém na lista de espera.</div>';
    drawer("Lista de espera (" + L.length + ")", '<div class="sect">' + lista + "</div>" + form, '<button class="btn btn-ghost" data-act="closemodal">Fechar</button>');
  }
  async function salvaEspera() {
    const nome = val("eNome"); if (!nome) return toast("Informe o nome.", true);
    await ok(sb.from("lista_espera").insert({ nome, telefone: val("eTel") || null, profissional_id: val("ePro") || null, preferencia: val("ePref") || null, observacao: val("eObs") || null, empresa_id: S.emp || null }));
    toast("Adicionado à lista de espera."); await abreEspera();
  }
  // ---------- arrastar a consulta para remarcar ----------
  let arrasta = null;
  async function moveCons(a, col, ev) {
    const c = C.cons.find(x => x.id === a.id); if (!c) return;
    const r = col.getBoundingClientRect(), mins = Math.round((HSTART * 60 + (ev.clientY - r.top - a.dy) / C.hh * 60) / 15) * 15, hora = fromMin(Math.max(HSTART * 60, Math.min(1425, mins))), dia = col.dataset.d, pro = ehProf() ? c.profissionalId : (col.dataset.p || c.profissionalId);
    if (dia === c.data && hora === c.hora && pro === c.profissionalId) return;
    if (!CANC(c.status)) { const cf = conflito(c.id, pro, dia, hora, c.duracao); if (cf) return toast(proNome(pro) + " já atende " + cf.pacienteNome + " às " + cf.hora + ". Escolha outro horário.", true); }
    if (!confirm("Mover " + c.pacienteNome + " para " + fmtData(dia + "T12:00:00-04:00") + " às " + hora + (pro !== c.profissionalId ? " com " + proNome(pro) : "") + "?")) return;
    const ini = new Date(toISO(dia, hora)), fm = new Date(ini.getTime() + c.duracao * 60000);
    try { await ok(sb.from("agendamentos").update({ inicio: ini.toISOString(), fim: fm.toISOString(), profissional_id: pro }).eq("id", c.id)); toast("Consulta movida."); await recarrega(true); } catch (e) { toast(e.message, true); }
  }
  document.addEventListener("dragstart", ev => { const el = ev.target.closest && ev.target.closest(".ev[draggable]"); if (!el) return; const r = el.getBoundingClientRect(); arrasta = { id: el.dataset.id, dy: ev.clientY - r.top }; ev.dataTransfer.effectAllowed = "move"; try { ev.dataTransfer.setData("text/plain", el.dataset.id); } catch (e) {} el.classList.add("dragging"); });
  document.addEventListener("dragend", () => { arrasta = null; document.querySelectorAll(".dragging,.dropcol").forEach(e => e.classList.remove("dragging", "dropcol")); });
  document.addEventListener("dragover", ev => { if (!arrasta) return; const col = ev.target.closest && ev.target.closest(".col"); if (!col) return; ev.preventDefault(); ev.dataTransfer.dropEffect = "move"; });
  document.addEventListener("drop", ev => { if (!arrasta) return; const col = ev.target.closest && ev.target.closest(".col"); if (!col) return; ev.preventDefault(); const a = arrasta; arrasta = null; moveCons(a, col, ev); });
  document.addEventListener("change", ev => { if (ev.target.id === "areaSel") { C.area = ev.target.value; pinta(); } if (ev.target.id === "modSel") { C.mod = ev.target.value; pinta(); } if (ev.target.id === "viewSel") { C.view = ev.target.value; salvaPrefs(); recarrega(); } });
  document.addEventListener("input", ev => { if (ev.target.id !== "agQ") return; const q = norm(ev.target.value); document.querySelectorAll(".agl label").forEach(l => { l.style.display = !q || norm(l.textContent).indexOf(q) !== -1 ? "" : "none"; }); });

  // ---------- eventos ----------
  const acoes = {
    hoje() { C.anchor = hojeISO(); recarrega(); }, nav(el) { const n = +el.dataset.n; if (C.view === "mes") { const y = +C.anchor.slice(0, 4), m = +C.anchor.slice(5, 7), d = new Date(Date.UTC(y, m - 1 + n, 1)); C.anchor = d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-01"; } else C.anchor = addDias(C.anchor, C.view === "prof" ? n : n * 7); recarrega(); },
    view(el) { C.view = el.dataset.v; salvaPrefs(); recarrega(); }, mv(el) { C.mv = el.dataset.m; salvaPrefs(); recarrega(); }, pickday(el) { C.anchor = el.dataset.d; recarrega(); }, goday(el) { C.anchor = el.dataset.d; C.view = "prof"; if (isMob()) { C.mv = "dia"; salvaPrefs(); } recarrega(); },
    zoom(el) { C.hh = Math.min(112, Math.max(40, C.hh + (+el.dataset.n) * 12)); salvaPrefs(); pinta(); }, allcols() { C.allCols = !C.allCols; pinta(); },
    sidetoggle() { C.sideOpen = !C.sideOpen; pinta(); }, minipick(el) { C.anchor = el.dataset.d; recarrega(); },
    minav(el) { const [y, m] = C.miniM.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + (+el.dataset.n), 1)); C.miniM = d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1); C.miniFor = C.anchor; pinta(); },
    agtoggle(el) { C.hideP[el.dataset.id] = !el.checked; salvaPrefs(); pinta(); }, agall() { C.hideP = {}; salvaPrefs(); pinta(); },
    vertudo() { C.hideP = {}; C.area = ""; C.mod = ""; salvaPrefs(); pinta(); },
    cons(el, ev) { ev.stopPropagation(); abreCons(el.dataset.id); }, newcons() { abreCons(null, { data: C.anchor }); }, newblq() { abreBlq(null, { pro: ehProf() ? S.perfil.profissional_id : "*" }); },
    blq(el, ev) { ev.stopPropagation(); abreBlq(el.dataset.id); },
    slot(el, ev) { if (!(ehGestao() || ehProf()) || ev.target.closest(".ev,.bl")) return; const r = el.getBoundingClientRect(), y = ev.clientY - r.top, mins = Math.round((HSTART * 60 + y / C.hh * 60) / 15) * 15; abreCons(null, { data: el.dataset.d, hora: fromMin(Math.max(0, Math.min(1425, mins))), pro: el.dataset.p || undefined }); },
    presenca(el, ev) { ev.stopPropagation(); marcaPresenca(el).catch(e => toast(e.message, true)); }, nada() {},
    confirmar(el, ev) { ev.stopPropagation(); ok(sb.from("agendamentos").update({ status: "confirmada" }).eq("id", el.dataset.id)).then(() => { toast("Consulta confirmada."); return recarrega(true); }).catch(e => toast(e.message, true)); },
    espera() { abreEspera().catch(e => toast(e.message, true)); }, espsalvar() { salvaEspera().catch(e => toast(e.message, true)); },
    espagendar(el) { const e = (C.espera || []).find(x => x.id === el.dataset.id); if (!e) return; fecha(); abreCons(null, { nome: e.nome, pid: e.paciente_id || "", pro: e.profissional_id || undefined, data: C.anchor }); },
    espok(el) { ok(sb.from("lista_espera").update({ atendido: true }).eq("id", el.dataset.id)).then(() => { toast("Saiu da lista de espera."); return abreEspera(); }).catch(e => toast(e.message, true)); },
    espdel(el) { if (!confirm("Excluir esta pessoa da lista de espera?")) return; ok(sb.from("lista_espera").delete().eq("id", el.dataset.id)).then(() => abreEspera()).catch(e => toast(e.message, true)); },
    closemodal() { fecha(); }, savecons() { salvaCons().catch(e => toast(e.message, true)); }, quick(el) { const s = el.dataset.s; if ($("fSt")) $("fSt").value = s; salvaCons(s).catch(e => toast(e.message, true)); },
    payadd() { const v = Number(val("fValor")) || 0, t = readPays().reduce((a, x) => a + x.valor, 0), box = $("payBox"), tmp = document.createElement("div"), pc = pkSel(), falta = pc ? pc.valor - pc.pago - readPays().filter(x => !x.id).reduce((a, x) => a + x.valor, 0) : v - t; tmp.innerHTML = payRow({ valor: Math.max(0, Math.round(falta * 100) / 100) }); box.appendChild(tmp.firstChild); updPaySum(); },
    paydel(el) { el.closest(".prow").remove(); updPaySum(); }, delcons() { excluiCons().catch(e => toast(e.message, true)); }, saveblq() { salvaBlq().catch(e => toast(e.message, true)); },
    delblq() { if (!confirm("Excluir este bloqueio?")) return; ok(sb.from("bloqueios").delete().eq("id", C.modal.blq)).then(() => { fecha(); toast("Bloqueio excluído."); return recarrega(true); }).catch(e => toast(e.message, true)); },
    pickpat(el) { const id = el.dataset.id, p = (C.sugs || []).find(x => x.id === id); C.modal.pid = id; C.modal.emp = p ? p.empresa_id : null; $("fPacQ").value = p ? p.nome : $("fPacQ").value; $("sug").hidden = true; if (id && ehGestao()) fillPacotes(id, "").catch(() => {}); }
  };
  document.addEventListener("click", ev => { const el = ev.target.closest("[data-act]"); if (!el || (el.tagName === "INPUT" && el.type === "checkbox" && ev.type === "click" && el.dataset.act !== "agtoggle")) return; if (el.dataset.act === "agtoggle") return; const f = acoes[el.dataset.act]; if (f) f(el, ev); });
  document.addEventListener("change", ev => { const el = ev.target.closest('[data-act="agtoggle"]'); if (el) acoes.agtoggle(el); });
  document.addEventListener("change", ev => { if (ev.target.classList && ev.target.classList.contains("pf")) { const i = ev.target.closest(".prow").querySelector(".pc"); if (i) i.hidden = !ehCartao(ev.target.value); } });
  document.addEventListener("input", ev => { if (ev.target.id === "cqIn") { C.cq = ev.target.value; pinta(); } if (ev.target.classList && (ev.target.classList.contains("pv"))) updPaySum(); });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && C.modal) fecha(); });

  document.addEventListener("click", ev => { if (ev.target.id === "drclose" || ev.target.id === "dscrim") fecha(); });
  C.html = html; C.pinta = pinta;
  setInterval(atualiza, 180000); window.addEventListener("focus", atualiza); document.addEventListener("visibilitychange", atualiza);
  window.calMontar = async function () {
    const raiz = document.createElement("div"); raiz.id = "calroot"; raiz.innerHTML = '<div class="empty">Carregando agenda…</div>';
    C.range = null; setTimeout(async () => { try { await carrega(true); } catch (e) { toast(e.message, true); } pinta(); }, 0);
    return raiz;
  };
})();
