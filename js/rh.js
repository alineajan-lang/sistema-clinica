// Meu RH: ponto, espelho, contracheques, férias e banco de horas (CLT) · recibos de repasse (PJ).
// Cada pessoa vê só o que é dela (regras no banco); a administração vê e edita tudo.
const RH = { aba: "equipe", colab: "", comp: "", mp: "", ciclo: "" };
const RH_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const RH_SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const RH_TIPOCQ = { mensal: "Mensal", "13_1": "13º – 1ª parcela", "13_2": "13º – 2ª parcela", ferias: "Férias", outro: "Outro" };
const RH_INSS = { desconta: "Desconta do salário", reembolsa: "Desconta e a clínica reembolsa", empresa: "Clínica assume (não desconta)" };
const RH_OCOR = { atestado: "Atestado", abono: "Abono", folga: "Folga", feriado: "Feriado", falta: "Falta" };
const r2 = v => Math.round((Number(v) || 0) * 100 + 1e-7) / 100;
const rhMin = m => { m = Math.round(m || 0); const s = m < 0 ? "−" : ""; m = Math.abs(m); return s + Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); };
const rhCompTxt = c => c ? RH_MESES[Number(c.slice(5, 7)) - 1] + "/" + c.slice(0, 4) : "";
const rhCompAnt = c => { let a = Number(c.slice(0, 4)), m = Number(c.slice(5, 7)) - 1; if (!m) { m = 12; a--; } return a + "-" + String(m).padStart(2, "0"); };
const rhCompProx = c => { let a = Number(c.slice(0, 4)), m = Number(c.slice(5, 7)) + 1; if (m > 12) { m = 1; a++; } return a + "-" + String(m).padStart(2, "0"); };
const rhDias = c => { const n = new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5, 7)), 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => c + "-" + String(i + 1).padStart(2, "0")); };
const rhDow = iso => new Date(iso + "T12:00:00-04:00").getUTCDay();
const rhDt = iso => iso ? fmtData(iso + "T12:00:00-04:00") : "";
const rhIniciais = n => (n || "").split(/\s+/).filter(p => p.length > 2 || /^[A-ZÁ-Ú]/.test(p)).map(p => p[0].toUpperCase() + ".").join(" ");
const rhEmpCod = id => (S.emps.find(e => e.id === id) || {}).codigo || "essencia";
function rhErro(e) {
  const m = e && e.message || String(e);
  return h("div", { class: "card" }, h("h1", {}, "Meu RH"), h("div", { class: "warn" }, /rh_|does not exist|schema cache/i.test(m) ? "O módulo de RH ainda não foi ativado no banco (falta rodar o arquivo rh.sql no Supabase)." : m));
}
// minutos <-> "8:00" / "+1:30" / "-0:45"
function rhParseHoras(t) {
  t = String(t || "").trim().replace(",", ".").replace("−", "-"); if (!t) return 0;
  const neg = t.startsWith("-"); t = t.replace(/^[+-]/, "");
  let m; if (t.includes(":")) { const [a, b] = t.split(":"); m = Number(a) * 60 + Number(b || 0); } else m = Math.round(Number(t) * 60);
  if (!isFinite(m)) throw new Error("Horas inválidas: use o formato 8:00 ou 1:30."); return neg ? -m : m;
}
const rhFmtHoras = m => (m < 0 ? "-" : "") + Math.floor(Math.abs(m) / 60) + ":" + String(Math.abs(m) % 60).padStart(2, "0");
// ---- ciclos de repasse PJ: 21 → 8 e 9 → 20 ----
function rhCicloDe(iso) {
  const a = iso.slice(0, 7), d = Number(iso.slice(8, 10));
  if (d >= 21) return { ini: a + "-21", fim: rhCompProx(a) + "-08" };
  if (d <= 8) return { ini: rhCompAnt(a) + "-21", fim: a + "-08" };
  return { ini: a + "-09", fim: a + "-20" };
}
const rhCiclos = n => { const l = []; let c = rhCicloDe(hojeISO()); for (let i = 0; i < n; i++) { l.push(c); c = rhCicloDe(addDias(c.ini, -1)); } return l; };
// ---- INSS 2026 (progressivo) ----
function rhINSS(base) {
  const F = [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]]; let ant = 0, t = 0;
  for (const [lim, al] of F) { if (base <= ant) break; t += (Math.min(base, lim) - ant) * al; ant = lim; }
  return r2(t);
}
// ---- espelho do mês (calculado das batidas aprovadas) ----
// pares entrada→saída de um dia; batida repetida em até 10 min é ignorada, mais que isso é registro faltando
function rhParDia(bs) {
  let trab = 0, aberto = null, fechou = null, semSaida = false, semEntrada = false;
  const perto = (a, b) => a && new Date(b) - new Date(a) <= 600000;
  bs.forEach(p => {
    if (p.tipo === "entrada") { if (aberto && !perto(aberto, p.momento)) semSaida = true; aberto = p.momento; }
    else if (aberto) { trab += (new Date(p.momento) - new Date(aberto)) / 60000; aberto = null; fechou = p.momento; }
    else if (!perto(fechou, p.momento)) semEntrada = true;
  });
  return { trab: Math.round(trab), aberto, semSaida, semEntrada };
}
const rhPrevisto = (c, ocs, d) => ocs.some(o => o.data === d && o.tipo !== "falta") || (c.admissao && d < c.admissao) ? 0 : Number((c.jornada || {})[rhDow(d)] || 0);
function rhCalcEspelho(c, comp, todosPts, todasOcs) {
  const dias = rhDias(comp), hoje = hojeISO();
  const pts = todosPts.filter(p => diaDe(p.momento).startsWith(comp)), ocs = todasOcs.filter(o => o.data.startsWith(comp));
  const linhas = dias.map(d => {
    const doDia = pts.filter(p => diaDe(p.momento) === d), bs = doDia.filter(p => p.status === "ok"), par = rhParDia(bs);
    const oc = ocs.filter(o => o.data === d), falta = oc.some(o => o.tipo === "falta");
    const previsto = d > hoje ? 0 : rhPrevisto(c, ocs, d), andamento = d === hoje;
    // dia passado sem registro completo fica fora do saldo até o ajuste (falta lançada desconta no salário, não no banco)
    let corrigir = "";
    if (d < hoje && !falta && !(c.admissao && d < c.admissao))
      corrigir = par.aberto || par.semSaida ? "sem saída" : par.semEntrada ? "sem entrada" : previsto > 0 && !bs.length ? "sem batida" : "";
    if (corrigir && doDia.some(p => p.status === "pendente")) corrigir += " (ajuste aguardando)";
    const conta = d < hoje && !corrigir;
    let saldo = conta ? par.trab - (falta ? 0 : previsto) : 0; if (Math.abs(saldo) <= 10) saldo = 0; // tolerância de 10 min/dia (art. 58 §1º CLT)
    const obs = oc.map(o => RH_OCOR[o.tipo] + (o.descricao ? " (" + o.descricao + ")" : ""));
    if (corrigir) obs.push("A corrigir: " + corrigir);
    if (andamento && (bs.length || previsto)) obs.push("Em andamento");
    return { d, s: RH_SEM[rhDow(d)], b: bs.map(p => (p.tipo === "entrada" ? "E " : "S ") + hhmm(p.momento)).join("  "), t: par.trab, p: previsto, sd: saldo, o: obs.join("; "), ab: !!par.aberto, f: falta, cr: !!corrigir, an: andamento, conta };
  });
  const tot = { trab: 0, prev: 0, saldo: 0, faltas: 0, diasTrab: 0, corrigir: 0 };
  linhas.forEach(l => { tot.trab += l.t; if (l.conta) tot.prev += l.p; tot.saldo += l.sd; if (l.f) tot.faltas++; if (l.t > 0) tot.diasTrab++; if (l.cr) tot.corrigir++; });
  return { comp, nome: c.nome, linhas, tot, pendentes: pts.filter(p => p.status === "pendente").length, ocs };
}
async function rhEspelho(c, comp) {
  const dias = rhDias(comp), de = dias[0], fim = dias[dias.length - 1];
  const [pts, ocs] = await Promise.all([
    ok(sb.from("rh_ponto").select("*").eq("colaborador_id", c.id).gte("momento", toISO(de, "00:00")).lt("momento", toISO(addDias(fim, 1), "00:00")).order("momento")),
    ok(sb.from("rh_ocorrencias").select("*").eq("colaborador_id", c.id).gte("data", de).lte("data", fim).order("data"))]);
  return rhCalcEspelho(c, comp, pts, ocs);
}
// ---- horas: hoje, semana e banco (fechamentos lançados + meses ainda em aberto) ----
const rhDadosHoras = ids => Promise.all(["rh_ponto", "rh_ocorrencias", "rh_banco_horas"].map((t, i) => todosOsDados(() => sb.from(t).select("*").in("colaborador_id", ids).order(i ? "data" : "momento").order("id"))));
function rhResumoHoras(c, pts, ocs, bh) {
  const hoje = hojeISO(), comp = hoje.slice(0, 7), meu = l => l.filter(x => x.colaborador_id === c.id), pt = meu(pts), oc = meu(ocs), mov = meu(bh);
  const fechados = new Set(mov.filter(b => b.origem === "espelho").map(b => b.data.slice(0, 7)));
  const comps = new Set([comp].concat(pt.map(p => diaDe(p.momento).slice(0, 7)), oc.map(o => o.data.slice(0, 7))));
  const abertos = [...comps].filter(k => k <= comp && !fechados.has(k)).sort().map(k => rhCalcEspelho(c, k, pt, oc));
  const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
  const lancado = soma(mov, b => b.minutos), aberto = soma(abertos, e => e.tot.saldo);
  const doDia = d => rhParDia(pt.filter(p => p.status === "ok" && diaDe(p.momento) === d)), par = doDia(hoje);
  const agora = () => par.trab + (par.aberto ? Math.max(0, Math.round((Date.now() - new Date(par.aberto)) / 60000)) : 0);
  const seg = addDias(hoje, -((rhDow(hoje) + 6) % 7)), semana = Array.from({ length: 7 }, (_, i) => addDias(seg, i));
  const antes = soma(semana.filter(d => d < hoje), d => doDia(d).trab);
  return { abertos, mov, lancado, aberto, banco: lancado + aberto, corrigir: [].concat(...abertos.map(e => e.linhas.filter(l => l.cr))),
    mes: abertos.find(e => e.comp === comp) || rhCalcEspelho(c, comp, pt, oc),
    hoje: { par, agora, prev: rhPrevisto(c, oc, hoje) }, semana: { agora: () => antes + agora(), prev: soma(semana, d => rhPrevisto(c, oc, d)) } };
}
const rhDiasTxt = l => l.length + " dia(s): " + l.slice(-6).map(x => rhDt(x.d).slice(0, 5)).join(", ") + (l.length > 6 ? " e outros" : "");
function rhTabEspelho(e) {
  const vis = e.linhas.filter(l => l.b || l.p || l.o || l.t), atual = e.comp === hojeISO().slice(0, 7);
  return h("div", {}, h("div", { class: "kpis" }, rhKpi("Trabalhado", rhMin(e.tot.trab)), rhKpi("Previsto", rhMin(e.tot.prev), "dias já fechados"), rhKpi("Saldo do mês", rhMin(e.tot.saldo), atual ? "até ontem" : "vai para o banco de horas"), rhKpi("Dias com ponto", e.tot.diasTrab)),
    e.tot.corrigir > 0 && h("div", { class: "warn" }, "A corrigir, " + rhDiasTxt(e.linhas.filter(l => l.cr)) + ". Ficam fora do saldo até o ajuste."),
    e.pendentes > 0 && h("div", { class: "warn" }, e.pendentes + " ajuste(s) aguardando aprovação da administração (ainda não entram na conta)."),
    vis.length ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Dia", "Batidas", "Trabalhado", "Previsto", "Saldo", "Ocorrência"].map((t, i) => h("th", { class: i >= 2 && i <= 4 ? "right" : "" }, t)))),
      h("tbody", {}, vis.map(l => h("tr", { style: l.cr ? "background:#fff3e0;color:#5c3b00" : false }, h("td", { class: "nowrap" }, rhDt(l.d).slice(0, 5) + " " + l.s), h("td", {}, l.b), h("td", { class: "right nowrap" }, rhMin(l.t)), h("td", { class: "right nowrap" }, rhMin(l.p)), h("td", { class: "right nowrap" }, l.sd ? rhMin(l.sd) : "—"), h("td", { class: "small" }, l.o)))))) : vazio("Nenhum registro neste mês."));
}
const rhKpi = (t, v, s) => h("div", { class: "kpi" }, h("div", { class: "kpi-t" }, t), h("div", { class: "kpi-v" }, v), s && h("div", { class: "small muted" }, s));
const rhChip = st => h("span", { class: "chip " + ({ rascunho: "agendada", liberado: "rosa", assinado: "realizada", pendente: "rosa", recusado: "faltou", ok: "realizada", prevista: "agendada", aprovada: "rosa", gozada: "realizada", cancelada: "faltou" }[st] || "") }, ({ rascunho: "rascunho", liberado: "para assinar", assinado: "assinado", pendente: "aguardando", recusado: "recusado", ok: "ok" }[st] || st));
function rhTabela(cab, linhas, dir, vazioTxt) {
  if (!linhas.length) return vazio(vazioTxt || "Nada por aqui ainda.");
  return h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, cab.map((t, i) => h("th", { class: (dir || []).includes(i) ? "right" : "" }, t)))),
    h("tbody", {}, linhas.map(l => h("tr", {}, l.map((v, i) => h("td", { class: (dir || []).includes(i) ? "right nowrap" : "" }, v)))))));
}
// ---- cálculo do recibo de repasse (PJ) ----
async function rhCalcRecibo(c, ini, fim) {
  let prof = S.profs.find(p => p.id === c.profissional_id);
  if (!prof && c.profissional_id) prof = await ok(sb.from("profissionais").select("*").eq("id", c.profissional_id).maybeSingle());
  if (!prof) throw new Error("Ligue " + c.nome + " a um profissional da agenda (Meu RH → Equipe).");
  const de = toISO(ini, "00:00"), ate = toISO(addDias(fim, 1), "00:00");
  const ags = await todosOsDados(() => { let x = sb.from("agendamentos").select("id,inicio,status,empresa_id,paciente:pacientes(nome)").eq("profissional_id", prof.id).eq("status", "realizada").gte("inicio", de).lt("inicio", ate).order("inicio"); if (c.empresa_id) x = x.eq("empresa_id", c.empresa_id); return x; });
  const v = Number(prof.repasse_valor || 0); let itens = [], regra = "Sem regra de repasse cadastrada";
  if (prof.repasse_tipo === "percentual") {
    regra = v + "% do valor recebido no período";
    const pgs = await todosOsDados(() => { let x = sb.from("pagamentos").select("id,valor,pago_em,empresa_id,paciente:pacientes(nome),agendamento:agendamentos(profissional_id),pacote:pacotes(profissional_id)").gte("pago_em", de).lt("pago_em", ate).order("pago_em"); if (c.empresa_id) x = x.eq("empresa_id", c.empresa_id); return x; });
    itens = pgs.filter(p => ((p.agendamento && p.agendamento.profissional_id) || (p.pacote && p.pacote.profissional_id)) === prof.id)
      .map(p => ({ data: diaDe(p.pago_em), paciente: rhIniciais(p.paciente && p.paciente.nome), recebido: r2(p.valor), repasse: r2(p.valor * v / 100) }));
  } else if (prof.repasse_tipo === "fixo") {
    regra = brl(v) + " por consulta realizada";
    itens = ags.map(a => ({ data: diaDe(a.inicio), paciente: rhIniciais(a.paciente && a.paciente.nome), recebido: 0, repasse: r2(v) }));
  }
  return { itens, valor: r2(itens.reduce((s, i) => s + i.repasse, 0)), realizadas: ags.length, regra };
}
// ---- contracheque mensal: rascunho a partir do cadastro e do espelho ----
async function rhGerarItens(c, comp) {
  const e = await rhEspelho(c, comp), sal = Number(c.salario || 0), bon = Number(c.bonificacao || 0);
  const itens = [{ d: "Salário base", r: "30 dias", p: r2(sal), x: 0 }];
  if (bon) itens.push({ d: "Bonificação", r: "", p: r2(bon), x: 0 });
  const descFalta = e.tot.faltas ? r2(sal / 30 * e.tot.faltas) : 0;
  if (descFalta) itens.push({ d: "Faltas não justificadas", r: e.tot.faltas + " dia(s)", p: 0, x: descFalta });
  const base = r2(sal - descFalta), inss = rhINSS(base), info = { base_inss: base, inss, fgts: r2(base * 0.08), dias_trab: e.tot.diasTrab, faltas: e.tot.faltas, corrigir: e.tot.corrigir, pagamento: c.pagamento || "" };
  if (c.inss_modo === "desconta") itens.push({ d: "INSS", r: (inss / (base || 1) * 100).toFixed(2).replace(".", ",") + "%", p: 0, x: inss });
  else if (c.inss_modo === "reembolsa") { itens.push({ d: "INSS", r: (inss / (base || 1) * 100).toFixed(2).replace(".", ",") + "%", p: 0, x: inss }); itens.push({ d: "Reembolso do INSS (pago pela clínica)", r: "", p: inss, x: 0 }); }
  else info.inss_empresa = inss;
  if (Number(c.vt_dia) > 0) itens.push({ d: "Vale-transporte", r: e.tot.diasTrab + " dia(s)", p: r2(Number(c.vt_dia) * e.tot.diasTrab), x: 0 });
  if (c.desconta_vt) itens.push({ d: "Desconto do vale-transporte (6%)", r: "6%", p: 0, x: r2(Math.min(sal * 0.06, Number(c.vt_dia || 0) * e.tot.diasTrab)) });
  return { itens, info };
}
const rhTotais = itens => { const p = r2(itens.reduce((s, i) => s + Number(i.p || 0), 0)), x = r2(itens.reduce((s, i) => s + Number(i.x || 0), 0)); return { total_prov: p, total_desc: x, liquido: r2(p - x) }; };
// ---- assinatura da própria pessoa ----
async function rhMinhaImagem(c) {
  let chave = "";
  if (ehGestao()) { const L = await ASSIN.nomesRecepcao(), pn = semAcento(c.nome).split(" ")[0], m = L.find(x => semAcento(x.nome).split(" ")[0] === pn); chave = m ? m.nome : c.nome; }
  let img = await ASSIN.minha(chave, true);
  if (!img) {
    img = await ASSIN.pad("Sua assinatura", "Desenhe como você assina. Ela fica guardada para os próximos documentos."); if (!img) return null;
    const r = await sb.from("assinaturas").upsert({ perfil_id: S.perfil.id, nome: chave, imagem: JSON.stringify(img), atualizado_em: new Date().toISOString() }, { onConflict: "perfil_id,nome" });
    if (r.error) throw new Error(r.error.message);
  }
  return img;
}
async function rhAssinObj(c, conteudo, img) {
  const em = new Date().toISOString(), hash = await ASSIN.sha256(JSON.stringify(conteudo) + "|" + c.nome + "|" + em);
  return { nome: c.nome, registro: "", area: "", cargo: c.cargo || (c.vinculo === "pj" ? "Prestador(a) de serviço" : "Colaborador(a)"), tipo: "colaborador", em, hash, codigo: hash.slice(0, 12).toUpperCase(), imagem: img.t ? { t: img.t, r: img.r } : { png: img.png, r: img.r } };
}
async function rhAssinar(c, conteudo, rpc) {
  const img = await rhMinhaImagem(c); if (!img) return false;
  const a = await rhAssinObj(c, conteudo, img);
  const r = await rpc(a); if (r.error) throw new Error(r.error.message);
  toast("Assinado. Código " + a.codigo + "."); return true;
}
// ---- PDF (mesmo cabeçalho dos documentos da clínica) ----
const RHPDF = (function () {
  const cache = {};
  async function binB64(url) { if (cache[url]) return cache[url]; const b = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return (cache[url] = btoa(s)); }
  async function imgData(url) { if (cache[url]) return cache[url]; const blob = await (await fetch(url)).blob(); return (cache[url] = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); })); }
  // o = { emp, titulo, sub, info: [[k, v]], cols: [{t, w, a}], linhas: [[...]], totais: [[k, v, negrito]], texto, assin, quem: {nome, cargo}, arquivo }
  async function gerar(o) {
    const TM = (PDFDOC.TEMAS || {}), T = TM[o.emp] || TM.essencia || { nome: "Clínica Essência", logo: "img/logo-essencia.png", logoW: 52, fundo: [255, 249, 237], tinta: [43, 43, 43], suave: [110, 110, 100], dest: [111, 138, 82], borda: [228, 223, 210], contato: "" };
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true }), ML = 18, MR = 192;
    const [fM, fS, fB, logo] = await Promise.all([binB64("fonts/Marcellus_400.ttf"), binB64("fonts/Mulish_400.ttf"), binB64("fonts/Mulish_700.ttf"), imgData(T.logo)]);
    doc.addFileToVFS("Marcellus.ttf", fM); doc.addFont("Marcellus.ttf", "Marcellus", "normal"); doc.addFileToVFS("Mulish.ttf", fS); doc.addFont("Mulish.ttf", "Mulish", "normal"); doc.addFileToVFS("MulishB.ttf", fB); doc.addFont("MulishB.ttf", "Mulish", "bold");
    const fonte = (st, sz, cor) => { doc.setFont("Mulish", st); doc.setFontSize(sz); doc.setTextColor(...(cor || T.tinta)); };
    const cab = () => {
      doc.setFillColor(...T.fundo); doc.rect(0, 0, 210, 40, "F");
      const pr = doc.getImageProperties(logo), lh = T.logoW * pr.height / pr.width; doc.addImage(logo, "PNG", 14, Math.max(2, (40 - lh) / 2), T.logoW, lh);
      if (T.contato) { fonte("normal", 9.5, T.suave); doc.text(T.contato, MR, 21, { align: "right" }); }
      doc.setDrawColor(...T.dest); doc.setLineWidth(0.6); doc.line(0, 40, 210, 40);
      doc.setDrawColor(...T.borda); doc.setLineWidth(0.3); doc.line(ML, 284, MR, 284); fonte("normal", 7.6, T.suave); (T.rodape || [T.nome]).forEach((l, i) => doc.text(l, 105, 288.4 + i * 3.4, { align: "center" }));
    };
    cab(); let y = 52;
    const quebra = need => { if (y + need > 278) { doc.addPage(); cab(); y = 50; } };
    doc.setFont("Marcellus", "normal"); doc.setFontSize(16); doc.setTextColor(...T.dest); doc.text(o.titulo, ML, y); y += 6;
    if (o.sub) { fonte("normal", 10, T.suave); doc.text(o.sub, ML, y); y += 7; }
    if (o.info && o.info.length) {
      y += 1; o.info.forEach(([k, v], i) => { const x = i % 2 ? 108 : ML; if (i % 2 === 0 && i) y += 5.2; fonte("bold", 8.6, T.suave); doc.text(k.toUpperCase(), x, y); fonte("normal", 9.6); doc.text(doc.splitTextToSize(String(v || "—"), 82)[0], x + 30, y); });
      y += 8;
    }
    if (o.cols) {
      const linhaCab = () => { doc.setFillColor(...T.borda); doc.rect(ML, y - 4.2, MR - ML, 6.2, "F"); fonte("bold", 8.6); let x = ML; o.cols.forEach(cl => { doc.text(cl.t, cl.a === "r" ? x + cl.w - 1.5 : x + 1.5, y, { align: cl.a === "r" ? "right" : "left" }); x += cl.w; }); y += 6.4; };
      linhaCab();
      o.linhas.forEach(l => {
        if (y > 272) { doc.addPage(); cab(); y = 50; linhaCab(); }
        fonte("normal", 8.6); let x = ML;
        o.cols.forEach((cl, i) => { const t = doc.splitTextToSize(String(l[i] == null ? "" : l[i]), cl.w - 3)[0] || ""; doc.text(t, cl.a === "r" ? x + cl.w - 1.5 : x + 1.5, y, { align: cl.a === "r" ? "right" : "left" }); x += cl.w; });
        doc.setDrawColor(...T.borda); doc.setLineWidth(0.2); doc.line(ML, y + 1.8, MR, y + 1.8); y += 5.6;
      });
      y += 2;
    }
    (o.totais || []).forEach(([k, v, b]) => { quebra(7); fonte(b ? "bold" : "normal", b ? 11 : 9.4); doc.text(k, 140, y, { align: "right" }); doc.text(v, MR - 1.5, y, { align: "right" }); y += b ? 6.6 : 5.2; });
    if (o.texto) { y += 3; fonte("normal", 9.4); const ls = doc.splitTextToSize(o.texto, MR - ML); quebra(ls.length * 4.6); doc.text(ls, ML, y); y += ls.length * 4.6 + 2; }
    // assinatura
    quebra(46); const yb = Math.max(y + 8, 222 > y + 8 && y < 200 ? y + 14 : y + 8), cx = 105, a = o.assin;
    if (a && a.imagem) {
      const img = a.imagem, r = img.r || 3;
      if (img.png && !img.t) { const hf = Math.min(16, 54 / r), wf = hf * r; doc.addImage(img.png, "PNG", cx - wf / 2, yb + 8 - hf, wf, hf); }
      else if (img.t) {
        doc.setLineWidth(0.38); doc.setDrawColor(22, 24, 31); doc.setFillColor(22, 24, 31); const hh = Math.min(16, 54 / r), w = hh * r, x0 = cx - w / 2, y0 = yb + 8 - hh;
        img.t.forEach(s => { if (s.length === 1) doc.circle(x0 + s[0][0] * w, y0 + s[0][1] * hh, 0.2, "F"); else for (let i = 1; i < s.length; i++) doc.line(x0 + s[i - 1][0] * w, y0 + s[i - 1][1] * hh, x0 + s[i][0] * w, y0 + s[i][1] * hh); });
      }
    }
    doc.setDrawColor(...T.tinta); doc.setLineWidth(0.25); doc.line(cx - 38, yb + 9.4, cx + 38, yb + 9.4);
    fonte("bold", 10.5); doc.text((a && a.nome) || o.quem.nome, cx, yb + 14.2, { align: "center" });
    fonte("normal", 8.8, T.suave); doc.text((a && a.cargo) || o.quem.cargo || "", cx, yb + 18.6, { align: "center" });
    fonte("normal", 6.8, T.suave);
    const carimbo = a ? "Assinado eletronicamente por " + a.nome + " (" + (a.cargo || "colaborador") + ", " + T.nome + ") em " + fmtDataHora(a.em) + " (Manaus). Código " + a.codigo + ". Confira em " + ASSIN.urlVerificar(a.codigo) : "Assinatura pendente: documento ainda não assinado pelo(a) colaborador(a).";
    doc.splitTextToSize(carimbo, 84).forEach((t, i) => doc.text(t, cx, yb + 23 + i * 2.9, { align: "center" }));
    PDFDOC.baixar(doc.output("blob"), o.arquivo);
  }
  return { gerar };
})();
const rhArq = (c, pre, suf) => (pre + "_" + semAcento(c.nome).split(" ").slice(0, 2).join("_") + "_" + suf + ".pdf").replace(/[^a-z0-9_.-]/gi, "_");
function rhPdfContracheque(c, q) {
  return RHPDF.gerar({ emp: rhEmpCod(c.empresa_id), titulo: "Recibo de pagamento de salário", sub: RH_TIPOCQ[q.tipo] + " · competência " + rhCompTxt(q.competencia),
    info: [["Colaborador", c.nome], ["Cargo", c.cargo], ["Admissão", rhDt(c.admissao)], ["Pagamento", (q.info && q.info.pagamento) || c.pagamento]],
    cols: [{ t: "Descrição", w: 78 }, { t: "Referência", w: 32 }, { t: "Proventos", w: 32, a: "r" }, { t: "Descontos", w: 32, a: "r" }],
    linhas: (q.itens || []).map(i => [i.d, i.r, Number(i.p) ? brl(i.p) : "", Number(i.x) ? brl(i.x) : ""]),
    totais: [["Total de proventos", brl(q.total_prov)], ["Total de descontos", brl(q.total_desc)], ["Valor líquido", brl(q.liquido), true]],
    texto: [q.info && q.info.base_inss != null ? "Base do INSS: " + brl(q.info.base_inss) + " · FGTS do mês (depósito da clínica, 8%): " + brl(q.info.fgts) + (q.info.inss_empresa ? " · INSS assumido pela clínica: " + brl(q.info.inss_empresa) : "") + "." : "", q.observacao || "", "Declaro ter recebido a importância líquida discriminada neste recibo."].filter(Boolean).join("\n"),
    assin: q.assin, quem: { nome: c.nome, cargo: c.cargo }, arquivo: rhArq(c, "Contracheque", q.competencia + (q.tipo !== "mensal" ? "_" + q.tipo : "")) });
}
function rhPdfEspelho(c, e, assin) {
  return RHPDF.gerar({ emp: rhEmpCod(c.empresa_id), titulo: "Espelho de ponto", sub: "Competência " + rhCompTxt(e.comp),
    info: [["Colaborador", c.nome], ["Cargo", c.cargo], ["Trabalhado", rhMin(e.tot.trab)], ["Previsto", rhMin(e.tot.prev)], ["Saldo do mês", rhMin(e.tot.saldo)], ["Faltas", e.tot.faltas]],
    cols: [{ t: "Dia", w: 20 }, { t: "Batidas", w: 62 }, { t: "Trabalhado", w: 22, a: "r" }, { t: "Previsto", w: 20, a: "r" }, { t: "Saldo", w: 18, a: "r" }, { t: "Ocorrência", w: 32 }],
    linhas: e.linhas.map(l => [rhDt(l.d).slice(0, 5) + " " + l.s, l.b, l.t ? rhMin(l.t) : "", l.p ? rhMin(l.p) : "", l.sd ? rhMin(l.sd) : "", l.o]),
    texto: "Horários registrados pelo relógio do servidor no momento da batida; ajustes só entram depois de aprovados. Variações de até 10 minutos por dia não são contadas (art. 58, §1º, da CLT). Reconheço como verdadeiros os registros acima.",
    assin, quem: { nome: c.nome, cargo: c.cargo }, arquivo: rhArq(c, "Espelho_ponto", e.comp) });
}
function rhPdfRecibo(c, r) {
  return RHPDF.gerar({ emp: rhEmpCod(c.empresa_id), titulo: "Recibo de repasse", sub: "Atendimentos de " + rhDt(r.ciclo_ini) + " a " + rhDt(r.ciclo_fim),
    info: [["Prestador(a)", c.nome], ["Pagamento", rhDt(r.pagamento_em)], ["Pix", c.pix], ["Valor", brl(r.valor)]],
    cols: [{ t: "Data", w: 30 }, { t: "Paciente", w: 68 }, { t: "Recebido", w: 38, a: "r" }, { t: "Repasse", w: 38, a: "r" }],
    linhas: (r.itens || []).map(i => [rhDt(i.data), i.paciente, Number(i.recebido) ? brl(i.recebido) : "", brl(i.repasse)]),
    totais: [["Total do repasse", brl(r.valor), true]],
    texto: [r.observacao || "", "Recebi a importância de " + brl(r.valor) + " referente ao repasse dos atendimentos realizados no período acima, como prestador(a) de serviço autônomo(a), sem vínculo empregatício. Pacientes identificados só pelas iniciais."].filter(Boolean).join("\n"),
    assin: r.assin, quem: { nome: c.nome, cargo: c.cargo }, arquivo: rhArq(c, "Recibo_repasse", r.ciclo_ini) });
}
function rhVerDoc(titulo, corpo, botoes) { return modal(titulo, corpo, botoes, "720px"); }
function rhCorpoCQ(q) {
  return h("div", {}, rhTabela(["Descrição", "Referência", "Proventos", "Descontos"], (q.itens || []).map(i => [i.d, i.r, Number(i.p) ? brl(i.p) : "", Number(i.x) ? brl(i.x) : ""]), [2, 3]),
    h("div", { class: "kv", style: "margin-top:10px" }, h("div", {}, "Proventos"), h("div", {}, brl(q.total_prov)), h("div", {}, "Descontos"), h("div", {}, brl(q.total_desc)), h("div", {}, h("b", {}, "Líquido")), h("div", {}, h("b", {}, brl(q.liquido)))),
    q.info && q.info.fgts != null && h("div", { class: "small muted", style: "margin-top:6px" }, "FGTS do mês (depósito da clínica): " + brl(q.info.fgts) + (q.info.inss_empresa ? " · INSS assumido pela clínica: " + brl(q.info.inss_empresa) : "")),
    q.observacao && h("p", { class: "small" }, q.observacao));
}
function rhCorpoRecibo(r) {
  return h("div", {}, rhTabela(["Data", "Paciente", "Recebido", "Repasse"], (r.itens || []).map(i => [rhDt(i.data), i.paciente, Number(i.recebido) ? brl(i.recebido) : "", brl(i.repasse)]), [2, 3], "Sem atendimentos no período."),
    h("div", { class: "kv", style: "margin-top:10px" }, h("div", {}, h("b", {}, "Total")), h("div", {}, h("b", {}, brl(r.valor))), h("div", {}, "Pagamento"), h("div", {}, rhDt(r.pagamento_em) || "—")), r.observacao && h("p", { class: "small" }, r.observacao));
}
// =====================================================================
async function vRH() {
  try {
    if (ehAdmin()) return await rhAdmin();
    const c = await ok(sb.from("rh_colaboradores").select("*").eq("perfil_id", S.perfil.id).eq("ativo", true).maybeSingle());
    if (!c) return h("div", { class: "card" }, h("h1", {}, "Meu RH"), vazio("Seu cadastro no RH ainda não foi feito. Fale com a administração."));
    return c.vinculo === "pj" ? await rhPJ(c) : await rhCLT(c);
  } catch (e) { return rhErro(e); }
}
// ---------------- CLT: bate ponto, assina espelho e contracheque ----------------
async function rhCLT(c) {
  const root = h("div", {}); let compSel = hojeISO().slice(0, 7), relogio;
  async function render() {
    const hoje = hojeISO(), comp = hoje.slice(0, 7), ant = rhCompAnt(comp);
    const [[pts, ocs, bh], cqs, fer, esps, docs] = await Promise.all([
      rhDadosHoras([c.id]),
      ok(sb.from("rh_contracheques").select("*").eq("colaborador_id", c.id).order("competencia", { ascending: false }).limit(36)),
      ok(sb.from("rh_ferias").select("*").eq("colaborador_id", c.id).neq("status", "cancelada").order("inicio", { ascending: false })),
      ok(sb.from("rh_espelhos").select("competencia,dados,assin,codigo,assinado_em").eq("colaborador_id", c.id).order("competencia", { ascending: false }).limit(24)),
      ok(sb.from("rh_documentos").select("*").eq("colaborador_id", c.id).order("criado_em", { ascending: false }))]);
    // o botão olha só as batidas de hoje (saída esquecida ontem não vira "saída" hoje)
    const deHoje = pts.filter(p => diaDe(p.momento) === hoje), validas = deHoje.filter(p => p.status !== "recusado"), ultimo = validas[validas.length - 1];
    const prox = !ultimo || ultimo.tipo === "saida" ? "entrada" : "saida";
    const r = rhResumoHoras(c, pts, ocs, bh);
    const kHoje = rhKpi("Hoje", rhMin(r.hoje.agora()), r.hoje.prev ? "de " + rhMin(r.hoje.prev) : "sem jornada hoje"), kSem = rhKpi("Esta semana", rhMin(r.semana.agora()), "de " + rhMin(r.semana.prev));
    clearInterval(relogio); const hora = h("div", { style: "font-size:2.2rem;font-weight:700;letter-spacing:1px" }, hhmm(new Date()));
    relogio = setInterval(() => { if (!document.body.contains(hora)) return clearInterval(relogio); hora.textContent = hhmm(new Date()); kHoje.children[1].textContent = rhMin(r.hoje.agora()); kSem.children[1].textContent = rhMin(r.semana.agora()); }, 15000);
    const bater = h("button", { class: "btn-p", style: "font-size:1.15rem;padding:14px 28px;min-width:240px", onclick: async ev => {
      if (ultimo && Date.now() - new Date(ultimo.momento) < 120000 && !confirm("Você bateu o ponto há menos de 2 minutos. Registrar de novo?")) return;
      ev.target.disabled = true;
      try { const r = await ok(sb.from("rh_ponto").insert({ colaborador_id: c.id, tipo: prox, origem: "app" }).select().single()); toast((r.tipo === "entrada" ? "Entrada" : "Saída") + " registrada às " + hhmm(r.momento) + "."); render(); }
      catch (e) { ev.target.disabled = false; toast(e.message, true); }
    } }, prox === "entrada" ? "Registrar entrada" : "Registrar saída");
    const esqueci = h("button", { class: "btn-s", onclick: () => rhModalAjuste(c, render) }, "Esqueci de bater");
    const cardPonto = h("div", { class: "card", style: "text-align:center" }, h("div", { class: "small muted" }, diaSemana(hoje)), hora,
      h("div", { style: "margin:12px 0" }, bater), h("div", { class: "small muted" }, "O horário é o do servidor, no momento do clique. Esqueceu? Peça o ajuste, que vai para aprovação."),
      h("div", { class: "row", style: "justify-content:center;margin-top:10px;flex-wrap:wrap;gap:6px" }, deHoje.length ? deHoje.map(p => h("span", { class: "chip " + (p.status === "ok" ? "realizada" : p.status === "pendente" ? "rosa" : "faltou") }, (p.tipo === "entrada" ? "Entrada " : "Saída ") + hhmm(p.momento) + (p.status !== "ok" ? " · " + (p.status === "pendente" ? "aguardando" : "recusado") : ""))) : h("span", { class: "muted small" }, "Nenhuma batida hoje.")),
      h("div", { style: "margin-top:10px" }, esqueci),
      h("div", { class: "kpis", style: "margin:14px 0 0" }, kHoje, kSem, rhKpi("Banco de horas", rhMin(r.banco), "provisório, até ontem")),
      r.corrigir.length > 0 && h("div", { class: "warn", style: "text-align:left" }, "Sem registro completo, " + rhDiasTxt(r.corrigir) + ". Não entram no banco até o ajuste. ", h("button", { class: "btn-s", onclick: () => rhModalAjuste(c, render, false, r.corrigir[r.corrigir.length - 1].d) }, "Pedir ajuste")));
    // espelho
    const assinados = Object.fromEntries(esps.filter(e => e.assin).map(e => [e.competencia, e]));
    const aviso = !assinados[ant] && (!c.admissao || c.admissao.slice(0, 7) <= ant) && h("div", { class: "warn" }, "O espelho de " + rhCompTxt(ant) + " está pronto para você conferir e assinar. ", h("button", { class: "btn-s", onclick: () => { compSel = ant; render(); } }, "Ver"));
    const comps = []; for (let k = comp, i = 0; i < 12; i++, k = rhCompAnt(k)) { if (c.admissao && k < c.admissao.slice(0, 7)) break; comps.push(k); }
    if (!comps.includes(compSel)) compSel = comp;
    const e = await rhEspelho(c, compSel), assinado = assinados[compSel];
    const cardEsp = h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow" }, "Espelho de ponto"), sel(comps.map(k => [k, rhCompTxt(k)]), compSel, { onchange: ev => { compSel = ev.target.value; render(); } })),
      rhTabEspelho(e),
      h("div", { class: "row", style: "margin-top:10px;flex-wrap:wrap" },
        assinado ? h("span", { class: "chip realizada" }, "Assinado em " + fmtDataHora(assinado.assinado_em) + " · código " + assinado.codigo)
          : compSel < comp ? h("button", { class: "btn-p", onclick: () => modal("Assinar o espelho de " + rhCompTxt(compSel), h("div", {}, h("p", {}, "Confira as batidas. Ao assinar, você confirma que os registros de " + rhCompTxt(compSel) + " estão corretos. Se algo estiver errado, peça o ajuste antes."), e.tot.corrigir > 0 && h("div", { class: "warn" }, "Há " + e.tot.corrigir + " dia(s) a corrigir neste mês.")),
            [{ t: "Cancelar" }, { t: "Assinar", p: true, f: async () => { const ok2 = await rhAssinar(c, { espelho: e.comp, linhas: e.linhas, tot: e.tot }, a => sb.rpc("rh_assinar_espelho", { p_comp: e.comp, p_dados: { linhas: e.linhas, tot: e.tot }, p_assin: a })); if (ok2 === false) return false; render(); } }]) }, "Assinar espelho")
            : h("span", { class: "small muted" }, "O espelho do mês atual pode ser assinado quando o mês terminar."),
        h("button", { onclick: async () => { try { await rhPdfEspelho(c, assinado ? Object.assign({}, e, (assinado.dados || {})) : e, assinado && assinado.assin); } catch (er) { toast(er.message, true); } } }, "⬇ PDF")));
    // contracheques
    const cardCQ = h("div", { class: "card" }, h("h2", {}, "Contracheques"), rhTabela(["Competência", "Tipo", "Líquido", "Situação", ""], cqs.map(q => [rhCompTxt(q.competencia), RH_TIPOCQ[q.tipo], brl(q.liquido), rhChip(q.status),
      h("div", { class: "row", style: "gap:6px;justify-content:flex-end" }, h("button", { class: q.status === "liberado" ? "btn-p" : "btn-s", onclick: () => rhVerDoc("Contracheque · " + RH_TIPOCQ[q.tipo] + " · " + rhCompTxt(q.competencia), rhCorpoCQ(q),
        [{ t: "Fechar" }, { t: "⬇ PDF", f: async () => { await rhPdfContracheque(c, q); return false; } }].concat(q.status === "liberado" ? [{ t: "Assinar", p: true, f: async () => { const r = await rhAssinar(c, { contracheque: q.id, competencia: q.competencia, tipo: q.tipo, itens: q.itens, liquido: q.liquido }, a => sb.rpc("rh_assinar", { p_tipo: "contracheque", p_id: q.id, p_assin: a })); if (r === false) return false; render(); } }] : [])) }, q.status === "liberado" ? "Ver e assinar" : "Ver"))]), [2], "Nenhum contracheque liberado ainda."));
    // férias, banco, valores, documentos
    const cardFer = h("div", { class: "card" }, h("h2", {}, "Férias"), rhTabela(["Período", "Dias", "Abono", "Pagamento até", "Situação"], fer.map(f => [rhDt(f.inicio) + " a " + rhDt(addDias(f.inicio, f.dias - 1)), f.dias, f.abono_dias || "—", rhDt(f.pagamento_em) || "—", rhChip(f.status)]), [1], "Nenhuma férias lançada."));
    const cardBH = h("div", { class: "card" }, h("h2", {}, "Banco de horas"), h("div", { class: "kpis" }, rhKpi("Saldo até ontem", rhMin(r.banco), r.banco >= 0 ? "a seu favor" : "a compensar"), rhKpi("Já fechado", rhMin(r.lancado)), rhKpi("Em aberto", rhMin(r.aberto), "provisório")),
      rhTabela(["Data", "Horas", "Motivo"], r.abertos.slice().reverse().filter(x => x.tot.saldo).map(x => [rhCompTxt(x.comp), rhMin(x.tot.saldo), h("span", { class: "chip agendada" }, "em aberto")]).concat(r.mov.slice().reverse().slice(0, 20).map(b => [rhDt(b.data), rhMin(b.minutos), b.motivo || ""])), [1], "Sem lançamentos."));
    const kv = [["Cargo", c.cargo], ["Admissão", rhDt(c.admissao)], ["Salário", brl(c.salario)], Number(c.bonificacao) ? ["Bonificação", brl(c.bonificacao)] : null, Number(c.vt_dia) ? ["Vale-transporte", brl(c.vt_dia) + " por dia trabalhado"] : null, ["INSS", RH_INSS[c.inss_modo]], ["Pagamento", c.pagamento], ["Pix", c.pix]].filter(x => x && x[1]);
    const cardVal = h("div", { class: "card" }, h("h2", {}, "Meus dados e valores"), h("div", { class: "kv" }, kv.map(([k, v]) => [h("div", {}, k), h("div", {}, v)])));
    const cardDocs = docs.length > 0 && h("div", { class: "card" }, h("h2", {}, "Documentos"), docs.map(d => h("div", {}, d.url ? h("a", { href: d.url, target: "_blank", rel: "noopener" }, d.titulo) : d.titulo)));
    root.replaceChildren(h("div", { class: "card" }, h("h1", {}, "Meu RH"), h("div", { class: "small muted" }, c.nome + " · " + (c.cargo || "CLT"))), aviso, cardPonto, cardEsp, cardCQ, h("div", { class: "grid2" }, cardFer, cardBH), cardVal, cardDocs);
  }
  await render(); return root;
}
function rhModalAjuste(c, depois, admin, dia) {
  const hoje = hojeISO(), iData = h("input", { type: "date", value: dia || hoje, max: hoje }), iHora = h("input", { type: "time" }), sTipo = sel([["entrada", "Entrada"], ["saida", "Saída"]], "entrada"), iMot = h("textarea", { rows: 2, placeholder: admin ? "Motivo do lançamento" : "Ex.: esqueci de bater a saída; saí às 18:05" });
  modal(admin ? "Lançar batida para " + c.nome : "Pedir ajuste de ponto", h("div", {}, h("div", { class: "row" }, campo("Dia", iData), campo("Horário", iHora), campo("Tipo", sTipo)), campo("Motivo", iMot),
    !admin && h("p", { class: "small muted" }, "O ajuste só entra no espelho depois que a administração aprovar.")),
    [{ t: "Cancelar" }, { t: admin ? "Lançar" : "Enviar pedido", p: true, f: async () => {
      if (!iData.value || !iHora.value) throw new Error("Informe o dia e o horário.");
      if (iMot.value.trim().length < 3) throw new Error("Explique o motivo.");
      await ok(sb.from("rh_ponto").insert({ colaborador_id: c.id, tipo: sTipo.value, origem: "ajuste", momento: toISO(iData.value, iHora.value), motivo: iMot.value.trim(), status: admin ? "ok" : "pendente" }));
      toast(admin ? "Batida lançada." : "Pedido enviado para aprovação."); depois && depois();
    } }]);
}
// ---------------- PJ: atendimentos do ciclo e recibos ----------------
async function rhPJ(c) {
  const root = h("div", {});
  async function render() {
    const ci = rhCicloDe(hojeISO());
    const [recs, docs] = await Promise.all([ok(sb.from("rh_recibos").select("*").eq("colaborador_id", c.id).order("ciclo_ini", { ascending: false }).limit(36)), ok(sb.from("rh_documentos").select("*").eq("colaborador_id", c.id).order("criado_em", { ascending: false }))]);
    let est = null; try { est = await rhCalcRecibo(c, ci.ini, ci.fim); } catch (e) { est = { erro: e.message }; }
    const cardCiclo = h("div", { class: "card" }, h("h2", {}, "Ciclo atual: " + rhDt(ci.ini) + " a " + rhDt(ci.fim)),
      est.erro ? h("div", { class: "small muted" }, "A estimativa aparece quando a administração terminar o seu cadastro.") :
        h("div", { class: "kpis" }, rhKpi("Consultas realizadas", est.realizadas), rhKpi("Repasse estimado", brl(est.valor), est.regra)),
      h("div", { class: "small muted" }, "Estimativa até agora. O valor final sai no recibo, que a administração libera no fim do ciclo."));
    const cardRec = h("div", { class: "card" }, h("h2", {}, "Recibos de repasse"), rhTabela(["Período", "Valor", "Pagamento", "Situação", ""], recs.map(r => [rhDt(r.ciclo_ini) + " a " + rhDt(r.ciclo_fim), brl(r.valor), rhDt(r.pagamento_em) || "—", rhChip(r.status),
      h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: r.status === "liberado" ? "btn-p" : "btn-s", onclick: () => rhVerDoc("Recibo · " + rhDt(r.ciclo_ini) + " a " + rhDt(r.ciclo_fim), rhCorpoRecibo(r),
        [{ t: "Fechar" }, { t: "⬇ PDF", f: async () => { await rhPdfRecibo(c, r); return false; } }].concat(r.status === "liberado" ? [{ t: "Assinar", p: true, f: async () => { const x = await rhAssinar(c, { recibo: r.id, ciclo: [r.ciclo_ini, r.ciclo_fim], itens: r.itens, valor: r.valor }, a => sb.rpc("rh_assinar", { p_tipo: "recibo", p_id: r.id, p_assin: a })); if (x === false) return false; render(); } }] : [])) }, r.status === "liberado" ? "Ver e assinar" : "Ver"))]), [1], "Nenhum recibo liberado ainda."));
    const kv = [["Função", c.cargo], ["Regra de repasse", est && est.regra], ["Pagamento", c.pagamento || "Dias 8 e 20 (ciclos 21→8 e 9→20)"], ["Pix", c.pix]].filter(x => x[1]);
    root.replaceChildren(h("div", { class: "card" }, h("h1", {}, "Meu RH"), h("div", { class: "small muted" }, c.nome + " · prestador(a) de serviço")), cardCiclo, cardRec,
      h("div", { class: "card" }, h("h2", {}, "Meus dados"), h("div", { class: "kv" }, kv.map(([k, v]) => [h("div", {}, k), h("div", {}, v)]))),
      docs.length > 0 && h("div", { class: "card" }, h("h2", {}, "Documentos"), docs.map(d => h("div", {}, d.url ? h("a", { href: d.url, target: "_blank", rel: "noopener" }, d.titulo) : d.titulo))));
  }
  await render(); return root;
}
// ---------------- Administração ----------------
async function rhAdmin() {
  const root = h("div", {});
  const ABAS = [["equipe", "Equipe"], ["ponto", "Ponto e horas"], ["contracheques", "Contracheques"], ["ferias", "Férias"], ["banco", "Banco de horas"], ["recibos", "Recibos PJ"]];
  async function render() {
    const colabs = await ok(sb.from("rh_colaboradores").select("*").order("nome"));
    const ativos = colabs.filter(c => c.ativo), clt = ativos.filter(c => c.vinculo === "clt"), pj = ativos.filter(c => c.vinculo === "pj");
    const pend = await ok(sb.from("rh_ponto").select("*").eq("status", "pendente").order("momento"));
    const tabs = h("div", { class: "tabs" }, ABAS.map(([k, t]) => h("button", { class: RH.aba === k ? "on" : "", onclick: () => { RH.aba = k; render(); } }, t + (k === "ponto" && pend.length ? " (" + pend.length + ")" : ""))));
    let corpo;
    try {
      if (RH.aba === "equipe") corpo = rhAbaEquipe(colabs, render);
      else if (RH.aba === "ponto") corpo = await rhAbaPonto(clt, colabs, pend, render);
      else if (RH.aba === "contracheques") corpo = await rhAbaCQ(clt, render);
      else if (RH.aba === "ferias") corpo = await rhAbaFerias(clt, colabs, render);
      else if (RH.aba === "banco") corpo = await rhAbaBanco(clt, render);
      else corpo = await rhAbaRecibos(pj, render);
    } catch (e) { corpo = h("div", { class: "card" }, h("div", { class: "warn" }, e.message || String(e))); }
    root.replaceChildren(h("div", { class: "card" }, h("h1", {}, "Meu RH · administração"), h("div", { class: "small muted" }, "Cada colaborador vê só o que é dele. Contracheques e recibos só aparecem para a pessoa depois de liberados. Os registros oficiais (eSocial, guias) continuam com a contabilidade."), tabs), corpo);
  }
  await render(); return root;
}
const rhSelColab = (lista, onch) => { if (!lista.find(c => c.id === RH.colab)) RH.colab = lista[0] ? lista[0].id : ""; return sel(lista.map(c => [c.id, c.nome]), RH.colab, { onchange: ev => { RH.colab = ev.target.value; onch(); } }); };
const rhSelComp = (onch, n, chave) => { const l = [], q = chave || "comp"; for (let k = hojeISO().slice(0, 7), i = 0; i < (n || 14); i++, k = rhCompAnt(k)) l.push(k); if (!RH[q]) RH[q] = l[q === "mp" ? 0 : 1]; return sel(l.map(k => [k, rhCompTxt(k)]), RH[q], { onchange: ev => { RH[q] = ev.target.value; onch(); } }); };
function rhAbaEquipe(colabs, render) {
  return h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow" }, "Equipe"), h("button", { class: "btn-p", onclick: () => rhModalColab(null, render) }, "+ Colaborador")),
    rhTabela(["Nome", "Vínculo", "Cargo", "Valores", "Login", ""], colabs.map(c => [h("b", {}, c.nome) , c.vinculo === "clt" ? "CLT" : "PJ", c.cargo || "", c.vinculo === "clt" ? brl(c.salario) + (Number(c.bonificacao) ? " + " + brl(c.bonificacao) : "") : "repasse da agenda", c.perfil_id ? "sim" : h("span", { class: "muted" }, "sem login"),
      h("div", { class: "row", style: "justify-content:flex-end;gap:6px" }, !c.ativo && h("span", { class: "chip faltou" }, "inativo"), h("button", { class: "btn-s", onclick: () => rhModalColab(c, render) }, "Editar"))]), [], "Nenhum colaborador cadastrado."),
    h("p", { class: "small muted" }, "Para a pessoa entrar no sistema, ela precisa de um login (Authentication do Supabase + perfil). Depois ligue o login aqui no cadastro."));
}
async function rhModalColab(c, render) {
  c = c || { vinculo: "clt", inss_modo: "empresa", jornada: { 1: 480, 2: 480, 3: 480, 4: 480, 5: 480, 6: 0, 0: 0 }, ativo: true, salario: 0, bonificacao: 0, vt_dia: 0 };
  let perfis = []; try { perfis = await ok(sb.from("perfis").select("id,nome,papel").order("nome")); } catch (e) {}
  const i = (v, p) => h("input", Object.assign({ value: v == null ? "" : v }, p || {}));
  const f = { nome: i(c.nome), vinculo: sel([["clt", "CLT"], ["pj", "PJ (prestador)"]], c.vinculo), cargo: i(c.cargo), empresa_id: sel([["", "Todas"]].concat(S.emps.map(e => [e.id, e.nome])), c.empresa_id),
    perfil_id: sel([["", "— sem login —"]].concat(perfis.map(p => [p.id, p.nome + " (" + p.papel + ")"])), c.perfil_id), profissional_id: sel([["", "— não atende na agenda —"]].concat(S.profs.map(p => [p.id, p.nome])), c.profissional_id),
    admissao: i(c.admissao, { type: "date" }), salario: i(c.salario, { type: "number", step: "0.01" }), bonificacao: i(c.bonificacao, { type: "number", step: "0.01" }), vt_dia: i(c.vt_dia, { type: "number", step: "0.01" }),
    inss_modo: sel(Object.entries(RH_INSS), c.inss_modo), desconta_vt: h("input", { type: "checkbox" }), pagamento: i(c.pagamento), pix: i(c.pix), ativo: h("input", { type: "checkbox" }), observacoes: h("textarea", { rows: 2 }, c.observacoes || "") };
  f.desconta_vt.checked = !!c.desconta_vt; f.ativo.checked = c.ativo !== false;
  const jor = c.jornada || {}, jIn = [1, 2, 3, 4, 5, 6, 0].map(d => [d, h("input", { value: rhFmtHoras(Number(jor[d] || 0)), style: "width:64px" })]);
  const docsBox = h("div", {});
  async function carregaDocs() {
    if (!c.id) { docsBox.replaceChildren(h("div", { class: "small muted" }, "Salve o cadastro para anexar documentos.")); return; }
    const ds = await ok(sb.from("rh_documentos").select("*").eq("colaborador_id", c.id).order("criado_em"));
    const t = h("input", { placeholder: "Título (ex.: Contrato de trabalho)" }), u = h("input", { placeholder: "Link (Google Drive)" });
    docsBox.replaceChildren(...ds.map(d => h("div", { class: "row" }, h("span", { class: "grow" }, d.url ? h("a", { href: d.url, target: "_blank", rel: "noopener" }, d.titulo) : d.titulo), h("button", { class: "btn-s", onclick: async () => { if (!confirm("Remover " + d.titulo + "?")) return; await ok(sb.from("rh_documentos").delete().eq("id", d.id)); carregaDocs(); } }, "Remover"))),
      h("div", { class: "row" }, t, u, h("button", { class: "btn-s", onclick: async () => { if (!t.value.trim()) return toast("Dê um título.", true); await ok(sb.from("rh_documentos").insert({ colaborador_id: c.id, titulo: t.value.trim(), url: u.value.trim() || null })); carregaDocs(); } }, "Adicionar")));
  }
  carregaDocs();
  modal(c.id ? "Editar " + c.nome : "Novo colaborador", h("div", {},
    h("div", { class: "grid2" }, campo("Nome completo", f.nome), campo("Vínculo", f.vinculo), campo("Cargo / função", f.cargo), campo("Empresa", f.empresa_id), campo("Login no sistema", f.perfil_id), campo("Profissional na agenda (PJ e psicólogos)", f.profissional_id), campo("Admissão", f.admissao), campo("Salário (CLT)", f.salario), campo("Bonificação", f.bonificacao), campo("Vale-transporte por dia", f.vt_dia), campo("INSS", f.inss_modo), campo("Pix", f.pix)),
    h("label", { class: "row", style: "gap:6px;margin-top:8px" }, f.desconta_vt, "Descontar 6% de vale-transporte"),
    campo("Como é pago", f.pagamento),
    h("label", {}, "Jornada prevista (horas por dia)"), h("div", { class: "row", style: "flex-wrap:wrap;gap:8px" }, jIn.map(([d, el]) => h("div", {}, h("div", { class: "small muted" }, RH_SEM[d]), el))),
    campo("Observações", f.observacoes), h("label", { class: "row", style: "gap:6px;margin-top:8px" }, f.ativo, "Ativo"),
    h("h3", { style: "margin-top:14px" }, "Documentos"), docsBox),
    [{ t: "Cancelar" }, { t: "Salvar", p: true, f: async () => {
      if (!f.nome.value.trim()) throw new Error("Informe o nome.");
      const jornada = {}; jIn.forEach(([d, el]) => { jornada[d] = rhParseHoras(el.value); });
      const row = { nome: f.nome.value.trim(), vinculo: f.vinculo.value, cargo: f.cargo.value.trim() || null, empresa_id: f.empresa_id.value || null, perfil_id: f.perfil_id.value || null, profissional_id: f.profissional_id.value || null, admissao: f.admissao.value || null,
        salario: Number(f.salario.value || 0), bonificacao: Number(f.bonificacao.value || 0), vt_dia: Number(f.vt_dia.value || 0), inss_modo: f.inss_modo.value, desconta_vt: f.desconta_vt.checked, jornada, pagamento: f.pagamento.value.trim() || null, pix: f.pix.value.trim() || null, ativo: f.ativo.checked, observacoes: f.observacoes.value.trim() || null };
      if (c.id) await ok(sb.from("rh_colaboradores").update(row).eq("id", c.id)); else await ok(sb.from("rh_colaboradores").insert(row));
      toast("Cadastro salvo."); render();
    } }], "760px");
}
// uma linha por pessoa: hoje, mês, banco e o que precisa de atenção
function rhCardResumo(clt, pts, ocs, bh, render) {
  const comp = hojeISO().slice(0, 7);
  const abrir = (c, mes) => { RH.colab = c.id; RH.mp = mes; render(); };
  const aviso = (txt, cls, f) => h("button", { class: "chip " + cls, style: "border:0;cursor:pointer;width:auto", onclick: f }, txt);
  const linhas = clt.map(c => {
    const r = rhResumoHoras(c, pts, ocs, bh), par = r.hoje.par, pend = pts.filter(p => p.colaborador_id === c.id && p.status === "pendente").length;
    const fechar = r.abertos.find(e => e.comp < comp && (e.tot.trab || e.tot.saldo));
    const hoje = par.aberto ? "desde " + hhmm(par.aberto) + " · " + rhMin(r.hoje.agora()) : par.trab ? "saiu · " + rhMin(par.trab) : r.hoje.prev ? "sem batida" : "—";
    const avisos = [r.corrigir.length && aviso(r.corrigir.length + " a corrigir", "faltou", () => abrir(c, r.corrigir[0].d.slice(0, 7))), pend && h("span", { class: "chip rosa" }, pend + " para aprovar"), fechar && aviso("fechar " + rhCompTxt(fechar.comp), "agendada", () => abrir(c, fechar.comp))].filter(Boolean);
    const nome = h("div", {}, h("a", { href: "#", onclick: ev => { ev.preventDefault(); abrir(c, comp); } }, h("b", {}, c.nome)), avisos.length > 0 && h("div", { style: "display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:4px" }, avisos));
    return [nome, h("b", {}, rhMin(r.banco)), rhMin(r.mes.tot.saldo), h("span", { class: "nowrap" }, hoje), rhMin(r.mes.tot.trab), rhMin(r.mes.tot.prev)];
  });
  return h("div", { class: "card" }, h("h2", {}, "Resumo de horas · " + rhCompTxt(comp)), rhTabela(["Colaborador", "Banco", "Saldo do mês", "Hoje", "Trabalhado", "Previsto"], linhas, [1, 2, 4, 5]),
    h("p", { class: "small muted" }, "Saldo e banco vão até ontem, com tolerância de 10 min por dia. Banco = fechamentos lançados + meses em aberto (provisório). Dias sem registro completo ficam fora. Toque no nome para ver o espelho."));
}
async function rhAbaPonto(clt, colabs, pend, render) {
  const nome = id => (colabs.find(c => c.id === id) || {}).nome || "";
  const cardPend = h("div", { class: "card" }, h("h2", {}, "Ajustes aguardando aprovação"), rhTabela(["Colaborador", "Dia e hora", "Tipo", "Motivo", ""], pend.map(p => [nome(p.colaborador_id), fmtDataHora(p.momento), p.tipo === "entrada" ? "Entrada" : "Saída", p.motivo || "",
    h("div", { class: "row", style: "gap:6px;justify-content:flex-end" }, h("button", { class: "btn-p", onclick: async () => { await ok(sb.from("rh_ponto").update({ status: "ok" }).eq("id", p.id)); toast("Aprovado."); render(); } }, "Aprovar"), h("button", { class: "btn-d", onclick: async () => { await ok(sb.from("rh_ponto").update({ status: "recusado" }).eq("id", p.id)); toast("Recusado."); render(); } }, "Recusar"))]), [], "Nenhum ajuste pendente."));
  if (!clt.length) return h("div", {}, cardPend, h("div", { class: "card" }, vazio("Nenhum colaborador CLT ativo.")));
  const sC = rhSelColab(clt, render), sM = rhSelComp(render, 14, "mp"), c = clt.find(x => x.id === RH.colab);
  const [[pts, ocs, bh], esp] = await Promise.all([rhDadosHoras(clt.map(x => x.id)), ok(sb.from("rh_espelhos").select("*").eq("colaborador_id", c.id).eq("competencia", RH.mp).maybeSingle())]);
  const e = rhCalcEspelho(c, RH.mp, pts.filter(p => p.colaborador_id === c.id), ocs.filter(o => o.colaborador_id === c.id));
  const passado = RH.mp < hojeISO().slice(0, 7), jaLancado = bh.some(b => b.colaborador_id === c.id && b.origem === "espelho" && b.data.slice(0, 7) === RH.mp);
  const lancar = passado && !jaLancado && h("button", { onclick: async () => {
    if (!confirm("Lançar " + rhMin(e.tot.saldo) + " no banco de horas de " + c.nome + "?" + (e.tot.corrigir ? "\n\nAtenção: " + e.tot.corrigir + " dia(s) a corrigir ficam FORA desse valor. Se corrigir depois, remova o lançamento em Banco de horas e lance de novo." : ""))) return;
    await ok(sb.from("rh_banco_horas").insert({ colaborador_id: c.id, data: rhDias(RH.mp).slice(-1)[0], minutos: e.tot.saldo, motivo: "Saldo do espelho de " + rhCompTxt(RH.mp), origem: "espelho" }));
    if (esp) await ok(sb.from("rh_espelhos").update({ lancado_banco: true }).eq("id", esp.id)); else await ok(sb.from("rh_espelhos").insert({ colaborador_id: c.id, competencia: RH.mp, dados: { linhas: e.linhas, tot: e.tot }, lancado_banco: true }));
    toast("Saldo lançado no banco de horas."); render();
  } }, "Lançar saldo no banco de horas");
  const iD = h("input", { type: "date" }), sT = sel(Object.entries(RH_OCOR), "atestado"), iDs = h("input", { placeholder: "Descrição (ex.: atestado SPA Alvorada, 2 dias)" });
  const cardOc = h("div", { class: "card" }, h("h2", {}, "Ocorrências de " + rhCompTxt(RH.mp)), h("p", { class: "small muted" }, "Atestado, abono, folga e feriado zeram a jornada prevista do dia. Falta desconta 1/30 do salário no contracheque e não entra no banco de horas."),
    rhTabela(["Dia", "Tipo", "Descrição", ""], e.ocs.map(o => [rhDt(o.data), RH_OCOR[o.tipo], o.descricao || "", h("button", { class: "btn-s", onclick: async () => { if (!confirm("Remover esta ocorrência?")) return; await ok(sb.from("rh_ocorrencias").delete().eq("id", o.id)); render(); } }, "Remover")]), [], "Nenhuma ocorrência."),
    h("div", { class: "row", style: "margin-top:8px;flex-wrap:wrap" }, iD, sT, h("div", { class: "grow" }, iDs), h("button", { class: "btn-s", onclick: async () => { if (!iD.value) return toast("Escolha o dia.", true); await ok(sb.from("rh_ocorrencias").insert({ colaborador_id: c.id, data: iD.value, tipo: sT.value, descricao: iDs.value.trim() || null })); render(); } }, "Adicionar")));
  return h("div", {}, rhCardResumo(clt, pts, ocs, bh, render), cardPend,
    h("div", { class: "card" }, h("div", { class: "row", style: "flex-wrap:wrap" }, h("h2", { class: "grow" }, "Espelho de ponto"), sC, sM), rhTabEspelho(e),
      h("div", { class: "row", style: "margin-top:10px;flex-wrap:wrap" }, esp && esp.assin ? h("span", { class: "chip realizada" }, "Assinado por " + c.nome.split(" ")[0] + " em " + fmtDataHora(esp.assinado_em)) : h("span", { class: "chip agendada" }, passado ? "Ainda não assinado" : "Mês em andamento"),
        jaLancado && h("span", { class: "chip rosa" }, "saldo já lançado no banco"), h("div", { class: "grow" }),
        h("button", { class: "btn-s", onclick: () => rhModalAjuste(c, render, true) }, "Lançar batida"), lancar,
        h("button", { onclick: async () => { try { await rhPdfEspelho(c, esp && esp.assin ? Object.assign({}, e, esp.dados || {}) : e, esp && esp.assin); } catch (er) { toast(er.message, true); } } }, "⬇ PDF"))),
    cardOc);
}
async function rhAbaCQ(clt, render) {
  const sM = rhSelComp(render, 14);
  const cqs = await ok(sb.from("rh_contracheques").select("*").eq("competencia", RH.comp).order("tipo"));
  const linhas = [];
  clt.forEach(c => {
    const meus = cqs.filter(q => q.colaborador_id === c.id);
    if (!meus.some(q => q.tipo === "mensal")) linhas.push([h("b", {}, c.nome), RH_TIPOCQ.mensal, "—", h("span", { class: "muted" }, "não gerado"), h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "btn-p", onclick: async () => { try { const g = await rhGerarItens(c, RH.comp); rhModalCQ(c, Object.assign({ competencia: RH.comp, tipo: "mensal", status: "rascunho", observacao: "" }, g), render); } catch (e) { toast(e.message, true); } } }, "Gerar rascunho"))]);
    meus.forEach(q => linhas.push([h("b", {}, c.nome), RH_TIPOCQ[q.tipo], brl(q.liquido), rhChip(q.status), h("div", { class: "row", style: "justify-content:flex-end;gap:6px" }, h("button", { class: "btn-s", onclick: () => rhModalCQ(c, q, render) }, q.status === "assinado" ? "Ver" : "Editar"), h("button", { class: "btn-s", onclick: async () => { try { await rhPdfContracheque(c, q); } catch (e) { toast(e.message, true); } } }, "PDF"))]));
  });
  const sCol = sel(clt.map(c => [c.id, c.nome]), clt[0] && clt[0].id), sTipo = sel(Object.entries(RH_TIPOCQ).filter(([k]) => k !== "mensal"), "13_2");
  return h("div", { class: "card" }, h("div", { class: "row", style: "flex-wrap:wrap" }, h("h2", { class: "grow" }, "Contracheques de " + rhCompTxt(RH.comp)), sM),
    h("p", { class: "small muted" }, "O rascunho sai do cadastro e do espelho de ponto (faltas, dias trabalhados para o VT, INSS 2026). Confira, ajuste e libere: só depois de liberado a pessoa vê e assina."),
    rhTabela(["Colaborador", "Tipo", "Líquido", "Situação", ""], linhas, [2], "Nenhum colaborador CLT ativo."),
    clt.length > 0 && h("div", { class: "row", style: "margin-top:10px;flex-wrap:wrap" }, h("span", { class: "small muted" }, "Outro contracheque (13º, férias…):"), sCol, sTipo, h("button", { class: "btn-s", onclick: () => { const c = clt.find(x => x.id === sCol.value); const base = Number(c.salario || 0) + (sTipo.value.startsWith("13") ? Number(c.bonificacao || 0) : 0); rhModalCQ(c, { competencia: RH.comp, tipo: sTipo.value, status: "rascunho", itens: [{ d: sTipo.value === "13_1" ? "13º salário – 1ª parcela (50%)" : sTipo.value === "13_2" ? "13º salário – 2ª parcela" : sTipo.value === "ferias" ? "Férias + 1/3" : "Descrição", r: "", p: sTipo.value === "13_1" ? r2(base / 2) : sTipo.value === "13_2" ? r2(base) : 0, x: 0 }].concat(sTipo.value === "13_2" ? [{ d: "Adiantamento da 1ª parcela", r: "", p: 0, x: r2(base / 2) }, { d: "INSS sobre o 13º", r: "", p: 0, x: rhINSS(base) }] : []), info: {}, observacao: "" }, render); } }, "Criar")));
}
function rhModalCQ(c, q, render) {
  const so = q.status === "assinado", itens = (q.itens || []).map(i => Object.assign({}, i)), tb = h("tbody", {}), tot = h("div", { class: "kv", style: "margin-top:8px" });
  const obs = h("textarea", { rows: 2, placeholder: "Observação que aparece no contracheque (opcional)" }, q.observacao || ""); if (so) obs.disabled = true;
  function desenha() {
    tb.replaceChildren(...itens.map((it, k) => h("tr", {}, ["d", "r", "p", "x"].map(key => h("td", {}, h("input", { value: it[key] == null ? "" : it[key], type: key === "p" || key === "x" ? "number" : "text", step: "0.01", disabled: so, style: key === "d" ? "min-width:180px" : "width:90px", oninput: ev => { it[key] = key === "p" || key === "x" ? Number(ev.target.value || 0) : ev.target.value; somar(); } }))),
      h("td", {}, !so && h("button", { class: "btn-s", onclick: () => { itens.splice(k, 1); desenha(); } }, "×")))));
    somar();
  }
  function somar() { const t = rhTotais(itens); tot.replaceChildren(h("div", {}, "Proventos"), h("div", {}, brl(t.total_prov)), h("div", {}, "Descontos"), h("div", {}, brl(t.total_desc)), h("div", {}, h("b", {}, "Líquido")), h("div", {}, h("b", {}, brl(t.liquido)))); }
  desenha();
  const info = q.info || {};
  async function salvar(status) {
    const t = rhTotais(itens), row = Object.assign({ colaborador_id: c.id, competencia: q.competencia, tipo: q.tipo, itens: itens.filter(i => (i.d || "").trim()), info, observacao: obs.value.trim() || null, status }, t);
    if (status === "liberado") row.liberado_em = new Date().toISOString();
    await ok(sb.from("rh_contracheques").upsert(row, { onConflict: "colaborador_id,competencia,tipo" }));
    toast(status === "liberado" ? "Liberado: " + c.nome.split(" ")[0] + " já pode ver e assinar." : "Rascunho salvo."); render();
  }
  modal("Contracheque · " + c.nome + " · " + RH_TIPOCQ[q.tipo] + " · " + rhCompTxt(q.competencia), h("div", {},
    !so && info.corrigir > 0 && h("div", { class: "warn" }, "Gerado com " + info.corrigir + " dia(s) a corrigir no ponto: confira o vale-transporte antes de liberar."),
    h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Descrição", "Referência", "Provento", "Desconto", ""].map(t => h("th", {}, t)))), tb)),
    !so && h("button", { class: "btn-s", style: "margin-top:6px", onclick: () => { itens.push({ d: "", r: "", p: 0, x: 0 }); desenha(); } }, "+ Linha"), tot,
    info.base_inss != null && h("div", { class: "small muted" }, "Base INSS " + brl(info.base_inss) + " · INSS calculado " + brl(info.inss) + " · FGTS (8%, depósito da clínica) " + brl(info.fgts) + (info.inss_empresa ? " · INSS assumido pela clínica " + brl(info.inss_empresa) : "") + " · dias com ponto: " + info.dias_trab + " · faltas: " + info.faltas),
    campo("Observação", obs), so && q.assin && h("div", { class: "chip realizada", style: "margin-top:8px" }, "Assinado em " + fmtDataHora(q.assinado_em) + " · código " + q.codigo)),
    so ? [{ t: "Fechar" }, { t: "⬇ PDF", f: async () => { await rhPdfContracheque(c, q); return false; } }]
      : [{ t: "Cancelar" }].concat(q.id && q.status === "rascunho" ? [{ t: "Excluir", d: true, f: async () => { if (!confirm("Excluir este rascunho?")) return false; await ok(sb.from("rh_contracheques").delete().eq("id", q.id)); render(); } }] : [],
        [{ t: q.status === "liberado" ? "Voltar a rascunho" : "Salvar rascunho", f: () => salvar("rascunho") }, { t: q.status === "liberado" ? "Salvar e manter liberado" : "Liberar para assinatura", p: true, f: () => salvar("liberado") }]), "820px");
}
async function rhAbaFerias(clt, colabs, render) {
  const fer = await ok(sb.from("rh_ferias").select("*").order("inicio", { ascending: false }));
  const nome = id => (colabs.find(c => c.id === id) || {}).nome || "";
  return h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow" }, "Férias"), clt.length > 0 && h("button", { class: "btn-p", onclick: () => rhModalFerias(null, clt, render) }, "+ Férias")),
    rhTabela(["Colaborador", "Período", "Dias", "Abono", "Pagar até", "Situação", ""], fer.map(f => [nome(f.colaborador_id), rhDt(f.inicio) + " a " + rhDt(addDias(f.inicio, f.dias - 1)), f.dias, f.abono_dias || "—", rhDt(f.pagamento_em) || "—", rhChip(f.status), h("button", { class: "btn-s", onclick: () => rhModalFerias(f, clt, render) }, "Editar")]), [2], "Nenhuma férias lançada."),
    h("p", { class: "small muted" }, "Lembretes da CLT: pagamento até 2 dias antes do início; aviso com 30 dias; não pode começar nos 2 dias que antecedem feriado ou o descanso semanal (quinta/sexta-feira, se o descanso é domingo)."));
}
function rhModalFerias(f, clt, render) {
  f = f || { status: "prevista", dias: 30, abono_dias: 0, colaborador_id: clt[0].id };
  const sC = sel(clt.map(c => [c.id, c.nome]), f.colaborador_id), iI = h("input", { type: "date", value: f.inicio || "" }), iD = h("input", { type: "number", min: 5, max: 30, value: f.dias }), iA = h("input", { type: "number", min: 0, max: 10, value: f.abono_dias || 0 });
  const iP = h("input", { type: "date", value: f.pagamento_em || "" }), iAi = h("input", { type: "date", value: f.aquisitivo_ini || "" }), iAf = h("input", { type: "date", value: f.aquisitivo_fim || "" }), sS = sel([["prevista", "Prevista"], ["aprovada", "Aprovada"], ["gozada", "Gozada"], ["cancelada", "Cancelada"]], f.status), iO = h("textarea", { rows: 2 }, f.observacao || "");
  const av = h("div", { class: "small" });
  const confere = () => { if (!iI.value) return av.replaceChildren(); const dw = rhDow(iI.value); if (!iP.value) iP.value = addDias(iI.value, -2); av.replaceChildren(h("div", { class: dw === 4 || dw === 5 || dw === 6 ? "warn" : "muted" }, "Termina em " + rhDt(addDias(iI.value, Number(iD.value || 0) - 1)) + (dw === 4 || dw === 5 || dw === 6 ? ". Atenção: início em " + RH_SEM[dw] + " pode cair nos 2 dias antes do descanso/feriado (art. 134 §3º)." : "."))); };
  iI.addEventListener("change", confere); iD.addEventListener("input", confere); confere();
  modal(f.id ? "Editar férias" : "Lançar férias", h("div", {}, h("div", { class: "grid2" }, campo("Colaborador", sC), campo("Situação", sS), campo("Início", iI), campo("Dias de descanso", iD), campo("Dias vendidos (abono)", iA), campo("Pagamento até", iP), campo("Período aquisitivo: início", iAi), campo("Período aquisitivo: fim", iAf)), av, campo("Observação", iO)),
    [{ t: "Cancelar" }].concat(f.id ? [{ t: "Excluir", d: true, f: async () => { if (!confirm("Excluir este lançamento de férias?")) return false; await ok(sb.from("rh_ferias").delete().eq("id", f.id)); render(); } }] : [], [{ t: "Salvar", p: true, f: async () => {
      if (!iI.value) throw new Error("Informe o início.");
      const row = { colaborador_id: sC.value, inicio: iI.value, dias: Number(iD.value), abono_dias: Number(iA.value || 0), pagamento_em: iP.value || null, aquisitivo_ini: iAi.value || null, aquisitivo_fim: iAf.value || null, status: sS.value, observacao: iO.value.trim() || null };
      if (f.id) await ok(sb.from("rh_ferias").update(row).eq("id", f.id)); else await ok(sb.from("rh_ferias").insert(row));
      toast("Férias salvas."); render();
    } }]));
}
async function rhAbaBanco(clt, render) {
  if (!clt.length) return h("div", { class: "card" }, vazio("Nenhum colaborador CLT ativo."));
  const [pts, ocs, bh] = await rhDadosHoras(clt.map(x => x.id)), todos = bh.slice().reverse();
  const res = Object.fromEntries(clt.map(x => [x.id, rhResumoHoras(x, pts, ocs, bh)]));
  const sC = rhSelColab(clt, render), c = clt.find(x => x.id === RH.colab), mov = todos.filter(b => b.colaborador_id === c.id);
  const iD = h("input", { type: "date", value: hojeISO() }), iH = h("input", { placeholder: "+1:30 ou -2:00", style: "width:120px" }), iM = h("input", { placeholder: "Motivo (ex.: compensação de saída antecipada em 23/11)" });
  return h("div", {}, h("div", { class: "kpis" }, clt.map(x => rhKpi(x.nome.split(" ")[0], rhMin(res[x.id].banco), "fechado " + rhMin(res[x.id].lancado) + " · em aberto " + rhMin(res[x.id].aberto)))),
    h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow" }, "Movimentos"), sC),
      rhTabela(["Data", "Horas", "Motivo", "Origem", ""], mov.map(b => [rhDt(b.data), rhMin(b.minutos), b.motivo || "", b.origem === "espelho" ? "espelho" : "manual", h("button", { class: "btn-s", onclick: async () => { if (!confirm("Remover este lançamento?" + (b.origem === "espelho" ? " O mês volta a contar como em aberto." : ""))) return; await ok(sb.from("rh_banco_horas").delete().eq("id", b.id)); render(); } }, "Remover")]), [1], "Sem lançamentos."),
      h("div", { class: "row", style: "margin-top:8px;flex-wrap:wrap" }, iD, iH, h("div", { class: "grow" }, iM), h("button", { class: "btn-s", onclick: async () => { let m; try { m = rhParseHoras(iH.value); } catch (e) { return toast(e.message, true); } if (!m) return toast("Informe as horas.", true); await ok(sb.from("rh_banco_horas").insert({ colaborador_id: c.id, data: iD.value, minutos: m, motivo: iM.value.trim() || null, origem: "manual" })); render(); } }, "Lançar")),
      h("p", { class: "small muted" }, "Pela lei, banco de horas por acordo individual escrito deve ser compensado em até 6 meses.")));
}
async function rhAbaRecibos(pj, render) {
  const cic = rhCiclos(8); if (!RH.ciclo || !cic.find(x => x.ini === RH.ciclo)) RH.ciclo = cic[1].ini;
  const ci = cic.find(x => x.ini === RH.ciclo);
  const sCi = sel(cic.map(x => [x.ini, rhDt(x.ini) + " a " + rhDt(x.fim)]), RH.ciclo, { onchange: ev => { RH.ciclo = ev.target.value; render(); } });
  const recs = await ok(sb.from("rh_recibos").select("*").eq("ciclo_ini", ci.ini));
  const linhas = pj.map(c => { const r = recs.find(x => x.colaborador_id === c.id);
    return [h("b", {}, c.nome), r ? brl(r.valor) : "—", r ? rhChip(r.status) : h("span", { class: "muted" }, "não gerado"), h("div", { class: "row", style: "justify-content:flex-end;gap:6px" },
      r ? h("button", { class: "btn-s", onclick: () => rhModalRecibo(c, r, render) }, r.status === "assinado" ? "Ver" : "Editar") : h("button", { class: "btn-p", onclick: async ev => { ev.target.disabled = true; try { const x = await rhCalcRecibo(c, ci.ini, ci.fim); rhModalRecibo(c, { ciclo_ini: ci.ini, ciclo_fim: ci.fim, pagamento_em: ci.fim, itens: x.itens, valor: x.valor, status: "rascunho", observacao: "Regra: " + x.regra + "." }, render); } catch (e) { toast(e.message, true); } ev.target.disabled = false; } }, "Gerar rascunho"),
      r && h("button", { class: "btn-s", onclick: async () => { try { await rhPdfRecibo(c, r); } catch (e) { toast(e.message, true); } } }, "PDF"))]; });
  return h("div", { class: "card" }, h("div", { class: "row", style: "flex-wrap:wrap" }, h("h2", { class: "grow" }, "Recibos de repasse (PJ)"), sCi),
    h("p", { class: "small muted" }, "Calculado pela regra de repasse do profissional: percentual = pagamentos recebidos dentro do ciclo; fixo = consultas realizadas no ciclo. Pacientes aparecem só pelas iniciais. Confira antes de liberar."),
    rhTabela(["Prestador(a)", "Valor", "Situação", ""], linhas, [1], "Nenhum prestador PJ cadastrado em Equipe."));
}
function rhModalRecibo(c, r, render) {
  const so = r.status === "assinado", itens = (r.itens || []).map(i => Object.assign({}, i)), box = h("div", {});
  const iV = h("input", { type: "number", step: "0.01", value: r.valor, disabled: so }), iP = h("input", { type: "date", value: r.pagamento_em || "", disabled: so }), iO = h("textarea", { rows: 2, disabled: so }, r.observacao || "");
  function desenha() {
    box.replaceChildren(rhTabela(["Data", "Paciente", "Recebido", "Repasse", ""], itens.map((i, k) => [rhDt(i.data), i.paciente, Number(i.recebido) ? brl(i.recebido) : "", brl(i.repasse), !so && h("button", { class: "btn-s", title: "Tirar do recibo", onclick: () => { itens.splice(k, 1); iV.value = r2(itens.reduce((s, x) => s + x.repasse, 0)); desenha(); } }, "×")]), [2, 3], "Sem atendimentos no período."));
  }
  desenha();
  async function salvar(status) {
    const row = { colaborador_id: c.id, ciclo_ini: r.ciclo_ini, ciclo_fim: r.ciclo_fim, pagamento_em: iP.value || null, itens, valor: r2(iV.value), observacao: iO.value.trim() || null, status };
    await ok(sb.from("rh_recibos").upsert(row, { onConflict: "colaborador_id,ciclo_ini" }));
    toast(status === "liberado" ? "Liberado: " + c.nome.split(" ")[0] + " já pode ver e assinar." : "Rascunho salvo."); render();
  }
  modal("Recibo · " + c.nome + " · " + rhDt(r.ciclo_ini) + " a " + rhDt(r.ciclo_fim), h("div", {}, box, h("div", { class: "grid2", style: "margin-top:8px" }, campo("Valor do repasse (pode ajustar)", iV), campo("Data do pagamento", iP)), campo("Observação", iO),
    so && h("div", { class: "chip realizada", style: "margin-top:8px" }, "Assinado em " + fmtDataHora(r.assinado_em) + " · código " + r.codigo)),
    so ? [{ t: "Fechar" }, { t: "⬇ PDF", f: async () => { await rhPdfRecibo(c, r); return false; } }]
      : [{ t: "Cancelar" }].concat(r.id && r.status === "rascunho" ? [{ t: "Excluir", d: true, f: async () => { if (!confirm("Excluir este rascunho?")) return false; await ok(sb.from("rh_recibos").delete().eq("id", r.id)); render(); } }] : [],
        [{ t: "Salvar rascunho", f: () => salvar("rascunho") }, { t: r.status === "liberado" ? "Salvar e manter liberado" : "Liberar para assinatura", p: true, f: () => salvar("liberado") }]), "760px");
}
