// Fechar o dia (gestão): consultas que passaram sem presença marcada ou sem pagamento, resolvidas na própria linha.
const FD_INICIO = "2026-11-14"; // desde quando a agenda é marcada só aqui; o histórico importado fica de fora

async function vFecharDia(q) {
  const hoje = hojeISO(), per = q.get("d") || "7", pf = q.get("f") || "";
  const go = novo => { const p = new URLSearchParams({ d: per, f: pf }); Object.entries(novo).forEach(([k, v]) => p.set(k, v)); [...p.keys()].forEach(k => { if (p.get(k) === "") p.delete(k); }); location.hash = "#/fechar?" + p; };
  const desde = per === "hoje" ? hoje : per === "tudo" ? FD_INICIO : addDias(hoje, -6);

  const campos = "id,inicio,status,valor,pacote_id,profissional_id,empresa_id,paciente_id,paciente:pacientes(nome),servico:servicos(nome),pacote:pacotes(numero),pagamentos(valor)";
  const todos = await todosOsDados(() => { let x = sb.from("agendamentos").select(campos).in("status", ["agendada", "confirmada", "realizada"]).gte("inicio", FD_INICIO + "T00:00:00-04:00").lte("inicio", new Date().toISOString()).order("inicio", { ascending: false }).order("id"); if (S.emp) x = x.eq("empresa_id", S.emp); if (pf) x = x.eq("profissional_id", pf); return x; });

  const saldo = a => Math.round((Number(a.valor || 0) - (a.pagamentos || []).reduce((s, x) => s + Number(x.valor), 0)) * 100) / 100;
  const semPresenca = a => a.status === "agendada" || a.status === "confirmada";
  const semPagamento = a => a.status === "realizada" && !a.pacote_id && (saldo(a) > 0.005 || (!(Number(a.valor) > 0) && !(a.pagamentos || []).length));
  const abertos = todos.filter(a => semPresenca(a) || semPagamento(a));
  const lista = abertos.filter(a => diaDe(a.inicio) >= desde), antigos = abertos.length - lista.length;

  // pacotes com vaga e pagamentos sem vínculo (para não cobrar duas vezes)
  const doPaciente = {}, usados = {}; let soltos = [];
  if (lista.length) {
    const emLotes = async (ids, montar) => { const r = []; for (let k = 0; k < ids.length; k += 80) r.push(...await todosOsDados(() => montar(ids.slice(k, k + 80)))); return r; };
    const pids = [...new Set(lista.map(a => a.paciente_id))], cp = "id,numero,tipo,sessoes_total,valor,valor_pago,profissional_id,vendido_em,paciente_id";
    const [meus, comp, sl] = await Promise.all([
      emLotes(pids, l => sb.from("pacotes").select(cp).in("paciente_id", l).order("numero", { ascending: false })),
      emLotes(pids, l => sb.from("pacote_pacientes").select("pacote_id,paciente_id").in("paciente_id", l)),
      emLotes(pids, l => sb.from("pagamentos").select("paciente_id,pago_em,valor").in("paciente_id", l).is("agendamento_id", null).is("pacote_id", null).gte("pago_em", addDias(FD_INICIO, -14) + "T00:00:00-04:00").order("pago_em"))
    ]);
    soltos = sl;
    meus.forEach(c => (doPaciente[c.paciente_id] = doPaciente[c.paciente_id] || []).push(c));
    if (comp.length) {
      const outros = await emLotes([...new Set(comp.map(x => x.pacote_id))], l => sb.from("pacotes").select(cp).in("id", l).order("numero", { ascending: false }));
      comp.forEach(x => { const c = outros.find(o => o.id === x.pacote_id), l = (doPaciente[x.paciente_id] = doPaciente[x.paciente_id] || []); if (c && !l.some(y => y.id === c.id)) l.push(c); });
    }
    const pkIds = [...new Set(Object.values(doPaciente).flat().map(c => c.id))];
    (await emLotes(pkIds, l => sb.from("agendamentos").select("id,pacote_id").in("pacote_id", l).not("status", "in", "(cancelada_paciente,cancelada_clinica,faltou)").order("id"))).forEach(x => { usados[x.pacote_id] = (usados[x.pacote_id] || 0) + 1; });
  }
  const comVaga = a => (doPaciente[a.paciente_id] || []).filter(c => (!c.profissional_id || c.profissional_id === a.profissional_id) && (usados[c.id] || 0) < c.sessoes_total).sort((x, y) => String(y.vendido_em || "").localeCompare(String(x.vendido_em || "")));
  const dm = d => fmtData(d).slice(0, 5);

  // ---- desenho ----
  const resumo = h("div", { class: "kpis", style: "margin:10px 0 0" }), pintores = [];
  const repinta = () => {
    pintores.forEach(f => f());
    resumo.replaceChildren(kpi("Sem presença marcada", lista.filter(semPresenca).length), kpi("Sem pagamento", lista.filter(semPagamento).length));
  };
  async function muda(a, patch) {
    const r = await ok(sb.from("agendamentos").update(patch).eq("id", a.id).select("id"));
    if (!r.length) throw new Error("Sem permissão para alterar esta consulta. Fale com a recepção.");
  }
  async function faz(a, patch, extra) {
    const antes = { status: a.status, pacote_id: a.pacote_id, pacote: a.pacote };
    await muda(a, patch);
    (a._volta = a._volta || []).push({ patch: Object.fromEntries(Object.keys(patch).map(k => [k, antes[k]])), antes });
    Object.assign(a, patch, extra || {});
  }
  async function desfaz(a) {
    const u = a._volta[a._volta.length - 1];
    await muda(a, u.patch);
    a._volta.pop();
    if (u.patch.pacote_id !== undefined && a.pacote_id) usados[a.pacote_id]--;
    Object.assign(a, u.antes);
  }
  function linha(a) {
    const acoes = h("div", { class: "fd-acoes" });
    const roda = async f => {
      acoes.querySelectorAll("button,select").forEach(e => { e.disabled = true; });
      try { await f(); } catch (e) { toast(e.message || String(e), true); }
      repinta();
    };
    const botao = (t, f, cls, titulo) => h("button", { class: "btn-s" + (cls ? " " + cls : ""), title: titulo || null, onclick: () => roda(f) }, t);
    const usaPacote = async c => {
      if (c.vendido_em && addDias(c.vendido_em, 60) < hoje && !confirm("O pacote #" + c.numero + " foi vendido em " + fmtData(c.vendido_em + "T12:00:00-04:00") + ". Usar mesmo assim?")) return;
      await faz(a, { pacote_id: c.id }, { pacote: { numero: c.numero } });
      usados[c.id] = (usados[c.id] || 0) + 1;
    };
    const rotulo = c => "#" + c.numero + " (" + (usados[c.id] || 0) + "/" + c.sessoes_total + (c.vendido_em ? ", de " + dm(c.vendido_em + "T12:00:00-04:00") : "") + ")";
    function pinta() {
      const volta = a._volta && a._volta.length ? h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); roda(() => desfaz(a)); } }, "desfazer") : null;
      const itens = [];
      if (semPresenca(a)) {
        itens.push(botao("✓ Compareceu", () => faz(a, { status: "realizada" }), "btn-p"), botao("Faltou", () => faz(a, { status: "faltou" })),
          sel([["", "Desmarcou…"], ["cancelada_paciente", "pelo paciente"], ["cancelada_clinica", "pela clínica"]], "", { style: "width:auto", title: "Cancela só esta consulta", onchange: e => { const v = e.target.value; if (v) roda(() => faz(a, { status: v })); } }), volta);
      } else if (semPagamento(a)) {
        const op = comVaga(a), perto = soltos.filter(x => x.paciente_id === a.paciente_id && Math.abs(new Date(x.pago_em) - new Date(a.inicio)) < 8 * 864e5);
        itens.push(h("span", { class: "chip faltou" }, saldo(a) > 0.005 ? brl(saldo(a)) + " sem pagamento" : "sem valor e sem pacote"),
          perto.length ? h("span", { class: "small fd-alerta" }, "Há pagamento sem vínculo: " + perto.map(x => brl(x.valor) + " em " + dm(x.pago_em)).join(", ") + ". Confira antes.") : null,
          botao("Receber", async () => { pgModal({ id: a.paciente_id, empresa_id: a.empresa_id }, doPaciente[a.paciente_id] || [], todos.filter(x => x.paciente_id === a.paciente_id && semPagamento(x)).map(x => ({ id: x.id, inicio: x.inicio, valor: Math.max(0, saldo(x)) })), a.id); }, "btn-p"),
          op.length === 1 ? botao("Usar pacote " + rotulo(op[0]), () => usaPacote(op[0])) : null,
          op.length > 1 ? sel([["", "Usar pacote…"]].concat(op.map(c => [c.id, rotulo(c)])), "", { style: "width:auto", onchange: e => { const c = op.find(x => x.id === e.target.value); if (c) roda(() => usaPacote(c)); } }) : null,
          volta);
      } else {
        itens.push(h("span", { class: "chip " + a.status }, STATUS[a.status]), a.pacote ? h("span", { class: "chip rosa" }, "Pacote #" + a.pacote.numero) : null, volta);
      }
      acoes.replaceChildren(...itens.filter(Boolean));
    }
    pintores.push(pinta);
    return h("div", { class: "fd-row" }, h("b", { class: "fd-hora" }, hhmm(a.inicio)),
      h("div", { class: "fd-quem" }, h("a", { href: "#/paciente/" + a.paciente_id + "?t=financeiro" }, a.paciente ? a.paciente.nome : "Paciente"), " ", empBadge(a.empresa_id),
        h("div", { class: "small muted" }, [nomeCurto(profNome(a.profissional_id)), a.servico ? a.servico.nome : ""].filter(Boolean).join(" · "))),
      acoes);
  }

  const dias = [...new Set(lista.map(a => diaDe(a.inicio)))];
  const blocos = dias.map(d => h("div", { class: "card" }, h("h2", {}, d === hoje ? "Hoje" : diaSemana(d)), lista.filter(a => diaDe(a.inicio) === d).sort((x, y) => new Date(x.inicio) - new Date(y.inicio)).map(linha)));
  repinta();

  const selD = sel([["hoje", "Só hoje"], ["7", "Últimos 7 dias"], ["tudo", "Desde 14/11"]], per, { style: "width:auto", onchange: e => go({ d: e.target.value }) });
  const selP = sel([["", "Todos os profissionais"]].concat(S.profs.filter(p => p.ativo || p.id === pf).map(p => [p.id, nomeCurto(p.nome)])), pf, { style: "width:auto;max-width:230px", onchange: e => go({ f: e.target.value }) });
  return h("div", {},
    h("div", { class: "card" }, h("h1", {}, "Fechar o dia"),
      h("div", { class: "small muted", style: "margin-bottom:8px" }, "Consultas que já passaram e ainda não têm presença marcada ou pagamento."),
      h("div", { class: "row" }, selD, selP),
      resumo,
      antigos > 0 && h("div", { class: "small", style: "margin-top:8px" }, "Há mais " + antigos + " em aberto antes deste período. ", h("a", { href: "#", onclick: e => { e.preventDefault(); go({ d: "tudo" }); } }, "Ver desde 14/11"))),
    blocos.length ? blocos : h("div", { class: "card" }, vazio("Nada em aberto neste período.")));
}
