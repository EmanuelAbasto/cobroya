"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BANKS, formatBankNotice, parseBankNotice, type Bank, type Payment, type PaymentStatus } from "@/lib/parser";

const STORAGE_KEY = "cobroya.demo.v1";
type View = "hoy" | "resumen" | "alertas" | "ajustes";
type DemoSide = "cliente" | "tendero";
type AlertItem = { id: string; title: string; detail: string; kind: "warning" | "error" | "info"; time: string };
type StoredState = { payments: Payment[]; alerts: AlertItem[]; voiceEnabled: boolean };

const money = (value: number) => new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB", minimumFractionDigits: 2 }).format(value);
const timeLabel = (date: string) => new Date(date).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" });
const makeId = () => `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

function amountWords(value: number) {
  const bolivianos = Math.floor(value);
  const cents = Math.round((value - bolivianos) * 100);
  return `Recibiste ${bolivianos} bolivianos${cents ? ` con ${cents} centavos` : ""}`;
}

function sampleData(): Payment[] {
  const now = Date.now();
  const examples: Array<[Bank, number, string, number]> = [
    ["Banco Andino", 25.5, "Juan Perez", 8], ["Banco del Valle", 18, "Maria Lopez", 22],
    ["Mi Banco Digital", 42.75, "Diego Rojas", 37], ["Banco Altiplano", 12, "Lucia Flores", 56],
    ["Banco Andino", 8.5, "Pedro Vargas", 74], ["Banco del Valle", 65, "Camila Soria", 103],
    ["Mi Banco Digital", 21.5, "Mario Arias", 128], ["Banco Altiplano", 32, "Sofia Lima", 166],
    ["Banco Andino", 14, "Valeria Cruz", 198], ["Banco del Valle", 9.5, "Andres Paz", 234],
    ["Mi Banco Digital", 55, "Carla Mendez", 268], ["Banco Altiplano", 16, "Rene Salas", 302],
  ];
  return examples.map(([bank, amount, sender, minutes], index) => {
    const received = new Date(now - minutes * 60_000);
    const latency = [740, 1280, 920, 2150, 6700, 1060, 1780, 890, 1320, 2700, 610, 1490][index];
    return {
      id: `sample-${index + 1}`, bank, amount, sender,
      rawText: formatBankNotice(bank, amount, sender, received),
      receivedAt: received.toISOString(), confirmLatencyMs: latency,
      status: "confirmado" as PaymentStatus, readCorrectly: true,
    };
  });
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (name === "sound") return <svg {...common}><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>;
  if (name === "check") return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>;
  if (name === "clock") return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
  if (name === "chart") return <svg {...common}><path d="M4 19V5m0 14h17M8 15v-4m5 4V7m5 8V9"/></svg>;
  if (name === "shield") return <svg {...common}><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>;
  if (name === "bag") return <svg {...common}><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>;
  if (name === "arrow") return <svg {...common}><path d="M5 12h14m-6-6 6 6-6 6"/></svg>;
  if (name === "alert") return <svg {...common}><path d="M10.3 4.3 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>;
}

export default function CobroYaDemo() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [activeView, setActiveView] = useState<View>("hoy");
  const [activeSide, setActiveSide] = useState<DemoSide>("cliente");
  const [amountInput, setAmountInput] = useState("25.50");
  const [senderInput, setSenderInput] = useState("Juan Perez");
  const [bankInput, setBankInput] = useState<Bank>(BANKS[0]);
  const [isSending, setIsSending] = useState(false);
  const [latestPaymentId, setLatestPaymentId] = useState<string | null>(null);
  const [verAmount, setVerAmount] = useState("");
  const [verSender, setVerSender] = useState("");
  const [verification, setVerification] = useState<{ kind: "confirmed" | "mismatch" | "missing"; message: string } | null>(null);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [cashTotal, setCashTotal] = useState("");
  const [closeResult, setCloseResult] = useState<number | null>(null);
  const [lastVoiceText, setLastVoiceText] = useState("");
  const voiceRef = useRef(false);
  const [clockNow, setClockNow] = useState(0);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as StoredState;
          setPayments(Array.isArray(parsed.payments) ? parsed.payments : []);
          setAlerts(Array.isArray(parsed.alerts) ? parsed.alerts : []);
          setVoiceEnabled(Boolean(parsed.voiceEnabled));
        }
      } catch {
        try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage is optional. */ }
      }
      setReady(true);
      setClockNow(Date.now());
    }, 0);
    return () => window.clearTimeout(loadTimer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ payments, alerts, voiceEnabled } satisfies StoredState));
    } catch {
      // The demo remains usable if storage is unavailable or full.
    }
  }, [payments, alerts, voiceEnabled, ready]);

  useEffect(() => {
    voiceRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayPayments = useMemo(() => {
    const today = new Date().toDateString();
    return payments.filter((payment) => new Date(payment.receivedAt).toDateString() === today).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }, [payments]);
  const total = todayPayments.reduce((sum, payment) => sum + (payment.status === "confirmado" ? payment.amount : 0), 0);
  const confirmed = todayPayments.filter((payment) => payment.status === "confirmado");
  const average = confirmed.length ? total / confirmed.length : 0;
  const fastRate = confirmed.length ? Math.round((confirmed.filter((payment) => payment.confirmLatencyMs < 5000).length / confirmed.length) * 100) : 0;
  const accurateRate = todayPayments.length ? Math.round((todayPayments.filter((payment) => payment.readCorrectly).length / todayPayments.length) * 100) : 0;
  const latestPayment = payments.find((payment) => payment.id === latestPaymentId) ?? todayPayments[0];

  const addAlert = useCallback((title: string, detail: string, kind: AlertItem["kind"] = "warning") => {
    setAlerts((current) => [{ id: makeId(), title, detail, kind, time: new Date().toISOString() }, ...current].slice(0, 40));
  }, []);

  const beep = () => {
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.value = 0.08;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.18);
    } catch {
      // The visible confirmation remains available when audio is unsupported.
    }
  };

  const sayPayment = useCallback((payment: Payment) => {
    const phrase = amountWords(payment.amount);
    setLastVoiceText(phrase);
    if (!voiceRef.current || typeof window === "undefined") return;
    if ("speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(`${phrase} con ${payment.bank}`);
      utterance.lang = "es-BO";
      const voices = window.speechSynthesis.getVoices();
      const voice = voices.find((item) => item.lang.toLowerCase().startsWith("es-bo"))
        ?? voices.find((item) => item.lang.toLowerCase().startsWith("es"));
      if (voice) {
        utterance.voice = voice;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } else {
        beep();
      }
    } else {
      beep();
    }
  }, []);

  const deliverNotice = useCallback((bank: Bank, rawText: string, initialAmount: number, initialSender: string, forceDuplicate = false) => {
    const startedAt = new Date();
    const latency = Math.random() < 0.05 ? 5500 + Math.random() * 1500 : 600 + Math.random() * 2600;
    const parsed = parseBankNotice(bank, rawText);
    const duplicate = forceDuplicate || payments.some((payment) => payment.amount === initialAmount && payment.sender.toLowerCase() === initialSender.toLowerCase() && startedAt.getTime() - new Date(payment.receivedAt).getTime() < 120_000);
    const payment: Payment = {
      id: makeId(), bank, amount: parsed?.amount ?? initialAmount, sender: parsed?.sender ?? initialSender,
      rawText, receivedAt: startedAt.toISOString(), confirmLatencyMs: Math.round(latency),
      status: !parsed ? "ilegible" : duplicate ? "dudoso" : "confirmado", readCorrectly: Boolean(parsed),
    };
    setPayments((current) => [payment, ...current]);
    setLatestPaymentId(payment.id);
    setIsSending(true);
    setActiveView("hoy");
    setActiveSide("tendero");
    window.setTimeout(() => {
      setIsSending(false);
      if (!parsed) addAlert("Aviso con formato desconocido", "No pude leer este aviso: verifica en tu banco", "error");
      else if (duplicate) addAlert("Posible pago duplicado", `${payment.sender} · ${money(payment.amount)} en menos de 2 minutos`, "warning");
      if (parsed && !duplicate) sayPayment(payment);
    }, latency);
  }, [addAlert, payments, sayPayment]);

  const submitPayment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0 || !senderInput.trim()) return;
    const notice = formatBankNotice(bankInput, amount, senderInput.trim(), new Date());
    deliverNotice(bankInput, notice, amount, senderInput.trim());
  };

  const runScenario = (scenario: "fake" | "duplicate" | "unknown") => {
    const sender = scenario === "duplicate" ? (latestPayment?.sender ?? "Juan Perez") : "Cliente Demo";
    const amount = scenario === "duplicate" ? (latestPayment?.amount ?? 25.5) : 25.5;
    if (scenario === "fake") {
      setVerification({ kind: "missing", message: "Sin aviso recibido. Una captura de pantalla no confirma un pago." });
      addAlert("Verificación sin coincidencia", "El cliente muestra una captura, pero no existe aviso bancario reciente", "error");
      setVerAmount(String(amount));
      setVerSender(sender);
      setActiveView("alertas");
      return;
    }
    if (scenario === "unknown") {
      deliverNotice("Banco Andino", "Transferencia QR realizada con éxito — operación aceptada", amount, sender);
      return;
    }
    const notice = formatBankNotice("Banco Andino", amount, sender, new Date());
    deliverNotice("Banco Andino", notice, amount, sender, true);
  };

  const verifyPayment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const expected = Number(verAmount);
    const cutoff = clockNow - 5 * 60_000;
    const recent = payments.filter((payment) => new Date(payment.receivedAt).getTime() >= cutoff && payment.status !== "ilegible");
    const candidate = verSender.trim()
      ? recent.find((payment) => payment.sender.toLowerCase() === verSender.trim().toLowerCase())
      : recent.find((payment) => payment.amount === expected);
    if (candidate && candidate.amount === expected) {
      setVerification({ kind: "confirmed", message: `Pago confirmado: ${money(candidate.amount)} de ${candidate.sender} · ${candidate.bank}.` });
    } else if (candidate) {
      setVerification({ kind: "mismatch", message: `Monto distinto: el aviso de ${candidate.sender} registra ${money(candidate.amount)}.` });
      addAlert("Monto distinto", `Se esperaba ${money(expected)}, el aviso registra ${money(candidate.amount)}.`, "warning");
    } else {
      const amountMatch = recent.find((payment) => payment.amount === expected);
      if (amountMatch && verSender.trim()) {
        setVerification({ kind: "mismatch", message: `El monto coincide, pero el nombre del aviso es ${amountMatch.sender}, no ${verSender.trim()}.` });
      } else {
        setVerification({ kind: "missing", message: "Sin aviso bancario coincidente en los últimos 5 minutos. Verifica en tu banco." });
        addAlert("Verificación sin coincidencia", `No se encontró un aviso reciente para ${money(expected)}.`, "error");
      }
    }
  };

  const loadSamples = () => {
    setPayments(sampleData());
    setAlerts([]);
    setLatestPaymentId("sample-1");
    setActiveView("hoy");
    setActiveSide("tendero");
  };

  const resetDemo = () => {
    setPayments([]);
    setAlerts([]);
    setLatestPaymentId(null);
    setVerification(null);
    setLastVoiceText("");
    setActiveView("hoy");
    setVoiceEnabled(false);
    setCloseResult(null);
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage is optional. */ }
  };

  const activateSound = () => {
    setVoiceEnabled(true);
    voiceRef.current = true;
    setLastVoiceText("Sonido activado. Los próximos pagos se anunciarán en voz alta.");
    if ("speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance("Sonido activado");
      utterance.lang = "es-BO";
      const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith("es"));
      if (voice) utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
    }
  };

  const bankTotals = BANKS.map((bank) => ({ bank, value: confirmed.filter((payment) => payment.bank === bank).reduce((sum, payment) => sum + payment.amount, 0) }));
  const maxBank = Math.max(...bankTotals.map((item) => item.value), 1);
  const hourTotals = Array.from({ length: 6 }, (_, index) => {
    const hour = new Date().getHours() - 5 + index;
    const count = confirmed.filter((payment) => new Date(payment.receivedAt).getHours() === (hour + 24) % 24).length;
    return { label: `${String((hour + 24) % 24).padStart(2, "0")}:00`, count };
  });
  const maxHour = Math.max(...hourTotals.map((item) => item.count), 1);

  return (
    <main>
      <div className="demo-banner"><span className="banner-dot" />Demo con datos simulados. Los nombres de bancos son ficticios.</div>
      <header className="topbar wrap">
        <a className="brand" href="#inicio" aria-label="CobroYa, inicio"><span className="brand-mark"><Icon name="sound" size={19} /></span><span>CobroYa<span className="brand-period">.</span></span></a>
        <nav className="top-links" aria-label="Navegación principal"><a href="#funciones">Funciones</a><a href="#como-funciona">Cómo funciona</a><a href="#precio">Precio</a></nav>
        <a className="top-cta" href="#demo">Abrir demo <Icon name="arrow" size={16} /></a>
      </header>

      <section className="hero wrap" id="inicio">
        <div className="hero-copy">
          <span className="eyebrow"><span className="live-dot" /> PAGOS QR, SIN DUDA</span>
          <h1>Confirma cada cobro QR <span>en segundos.</span></h1>
          <p>Tu tienda sigue vendiendo. CobroYa escucha el aviso de tu banco y te confirma el pago en voz alta.</p>
          <div className="hero-actions"><a className="button button-dark" href="#demo">Probar la demo <Icon name="arrow" size={17} /></a><span className="hero-note"><span className="mini-check"><Icon name="check" size={13} /></span>Sin conectarse a tu banco</span></div>
          <div className="hero-social"><div className="avatar-stack"><span>J</span><span>M</span><span>A</span></div><span>Hecho para la tienda<br /><strong>de todos los días</strong></span></div>
        </div>
        <div className="hero-visual" aria-label="Vista previa de la aplicación CobroYa">
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
          <div className="hero-phone"><div className="phone-notch" /><div className="phone-screen">
            <div className="phone-status"><span>9:41</span><span>●●● ▰</span></div>
            <div className="phone-head"><span className="brand-mark small"><Icon name="sound" size={15} /></span><div><strong>Buen día, Rosa</strong><small>Tu tienda está activa</small></div><span className="online-mark" /></div>
            <div className="today-label">TOTAL DE HOY</div><div className="phone-total">Bs 1.248<span>,50</span></div>
            <div className="phone-sub"><span className="trend-pill">↑ 12,8%</span> en 18 pagos</div>
            <div className="phone-notice"><div className="notice-top"><span className="notice-icon"><Icon name="check" size={16} /></span><span className="notice-time">AHORA MISMO</span></div><strong>¡Pago confirmado!</strong><div className="notice-amount">Bs 25,50</div><div className="notice-bank">Banco Andino · Juan Perez</div><div className="voice-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><span>♪</span></div><div className="spoken">“Recibiste 25 bolivianos con 50 centavos”</div></div>
            <div className="phone-recent"><span>Último movimiento</span><strong>Hoy, 14:32 <b>+ Bs 25,50</b></strong></div>
          </div></div>
          <div className="float-card float-card-top"><span className="float-icon"><Icon name="shield" size={17} /></span><span><strong>Pago verificado</strong><small>En 1,2 segundos</small></span><span className="float-ok">✓</span></div>
          <div className="float-card float-card-bottom"><span className="float-audio"><Icon name="sound" size={17} /></span><span><strong>¡Cobro recibido!</strong><small>Tu voz, tu ritmo</small></span></div>
          <div className="hero-caption">Tu caja en orden. Tu atención en el cliente.</div>
        </div>
      </section>

      <section className="proof-strip"><div className="wrap proof-inner"><div className="proof-number"><strong>1.142<span>M+</span></strong><span>transacciones QR en Bolivia<br />durante el primer semestre de 2026</span></div><div className="proof-divider" /><div className="proof-copy"><span className="proof-asterisk">✳</span><p>El QR ya es parte del día a día.<br /><strong>Confirmarlo no debería frenarlo.</strong></p></div><span className="proof-source">Fuente: BCB, citado por Erbol</span></div></section>

      <section className="section wrap" id="funciones"><div className="section-heading"><span className="eyebrow">MENOS DUDA, MÁS VENTA</span><h2>Todo lo que necesitas. <span>Sin complicar.</span></h2><p>Tu banco recibe el pago. CobroYa se encarga de que te enteres.</p></div>
        <div className="feature-grid">
          <article className="feature-card feature-green"><span className="feature-icon"><Icon name="sound" size={22} /></span><span className="feature-index">01 / AL INSTANTE</span><h3>Escucha el<br />«¡ya pagué!»</h3><p>La confirmación llega en voz alta para que no sueltes la atención ni la venta.</p><div className="feature-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><span>♪</span></div></article>
          <article className="feature-card feature-cream"><span className="feature-icon"><Icon name="chart" size={22} /></span><span className="feature-index">02 / TODO EN ORDEN</span><h3>Tu día,<br />cuadrado.</h3><p>Un resumen claro de tus cobros para cerrar caja con menos vueltas.</p><div className="mini-bars"><i style={{ height: "28%" }} /><i style={{ height: "53%" }} /><i style={{ height: "40%" }} /><i style={{ height: "72%" }} /><i style={{ height: "60%" }} /><i style={{ height: "92%" }} /><i style={{ height: "76%" }} /><i style={{ height: "100%" }} /></div></article>
          <article className="feature-card feature-lilac"><span className="feature-icon"><Icon name="shield" size={22} /></span><span className="feature-index">03 / TRANQUILIDAD</span><h3>Si algo no cuadra,<br />te avisa.</h3><p>Detecta pagos duplicados o sin notificación. La captura no es suficiente.</p><div className="feature-alert"><span><Icon name="alert" size={17} /></span><strong>Pago sin confirmar</strong><small>Verifica en tu banco</small></div></article>
        </div>
      </section>

      <section className="how-section" id="como-funciona"><div className="wrap how-layout"><div className="how-heading"><span className="eyebrow">ASÍ DE FÁCIL</span><h2>De QR a<br /><span>«pago recibido».</span></h2><p>Sin nuevas cuentas bancarias. Sin claves compartidas. Sin perder el ritmo de tu tienda.</p><a className="text-link" href="#demo">Mira cómo funciona <Icon name="arrow" size={17} /></a></div>
        <div className="steps-list"><article className="step"><span className="step-number">01</span><span className="step-icon step-icon-dark"><Icon name="bag" size={20} /></span><div><h3>El cliente paga por QR</h3><p>Como lo hace siempre, desde su banco o billetera.</p></div><span className="step-line" /></article><article className="step"><span className="step-number">02</span><span className="step-icon step-icon-yellow"><Icon name="info" size={20} /></span><div><h3>Tu banco te manda un aviso</h3><p>La notificación que ya llega a tu celular.</p></div><span className="step-line" /></article><article className="step"><span className="step-number">03</span><span className="step-icon step-icon-green"><Icon name="sound" size={20} /></span><div><h3>CobroYa lo anuncia y registra</h3><p>Escuchas el monto y sigues atendiendo.</p></div></article></div></div></section>

      <section className="demo-section" id="demo"><div className="wrap"><div className="section-heading demo-heading"><span className="eyebrow">PRUÉBALO TÚ</span><h2>Una venta. <span>Cero dudas.</span></h2><p>Simula un pago y mira qué escucha el tendero. No se mueve dinero real.</p></div>
        <div className="demo-tabs" role="tablist" aria-label="Vista de la demostración"><button className={activeSide === "cliente" ? "active" : ""} onClick={() => setActiveSide("cliente")} role="tab" aria-selected={activeSide === "cliente"}>Cliente</button><button className={activeSide === "tendero" ? "active" : ""} onClick={() => setActiveSide("tendero")} role="tab" aria-selected={activeSide === "tendero"}>Tendero {latestPayment && <span className="tab-count">{todayPayments.length}</span>}</button></div>
        <div className="demo-grid">
          <section className={`customer-card ${activeSide === "cliente" ? "mobile-active" : "mobile-hidden"}`} aria-label="Celular del cliente"><div className="panel-head"><div><span className="panel-kicker">VISTA DEL CLIENTE</span><h3>Celular del cliente</h3></div><span className="panel-device"><span /></span></div><p className="panel-description">Simula la pantalla después de pagar por QR.</p>
            <form onSubmit={submitPayment} className="payment-form"><label htmlFor="amount">Monto a pagar</label><div className="amount-field"><span>Bs</span><input id="amount" inputMode="decimal" type="number" min="0.5" step="0.01" value={amountInput} onChange={(event) => setAmountInput(event.target.value)} required /><span className="amount-currency">BOB</span></div><label htmlFor="sender">Nombre del cliente</label><input className="plain-input" id="sender" value={senderInput} onChange={(event) => setSenderInput(event.target.value)} placeholder="Ej. Juan Perez" maxLength={45} required /><label htmlFor="bank">Banco de origen</label><select className="plain-input" id="bank" value={bankInput} onChange={(event) => setBankInput(event.target.value as Bank)}>{BANKS.map((bank) => <option key={bank}>{bank}</option>)}</select><button className="button button-green pay-button" type="submit" disabled={isSending}>{isSending ? "Enviando aviso…" : "Pagar por QR"}<Icon name="arrow" size={17} /></button><div className="secure-note"><Icon name="shield" size={15} /> Simulación segura · No se realiza ningún cobro</div></form>
          </section>

          <section className={`merchant-panel ${activeSide === "tendero" ? "mobile-active" : "mobile-hidden"}`} aria-label="Celular del tendero"><div className="panel-head tender-head"><div><span className="panel-kicker">VISTA DE LA TIENDA</span><h3>Celular del tendero</h3></div><button className={`sound-toggle ${voiceEnabled ? "on" : ""}`} onClick={() => voiceEnabled ? setVoiceEnabled(false) : activateSound()} aria-pressed={voiceEnabled}><Icon name="sound" size={17} />{voiceEnabled ? "Voz activada" : "Activar sonido"}</button></div>
            <div className="merchant-phone"><div className="merchant-notch" /><div className="merchant-screen"><div className="merchant-status"><span>{clockNow ? new Date(clockNow).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) : "09:41"}</span><span>●●● ▰</span></div>
              <div className="merchant-apphead"><span className="brand-mark small"><Icon name="sound" size={14} /></span><strong>CobroYa</strong><span className="shop-status"><i /> En línea</span></div>
              <div className="merchant-content">
                {activeView === "hoy" && <><div className="merchant-greeting"><div><small>MIÉRCOLES · TU TIENDA</small><h4>Hola, tendero 👋</h4></div><span className="today-total"><small>HOY</small>{money(total)}</span></div>
                  {latestPayment ? <><div className={`confirmed-card ${latestPayment.status !== "confirmado" ? "confirmed-warning" : ""}`}><div className="confirmed-top"><span className="confirmed-symbol"><Icon name={latestPayment.status === "confirmado" ? "check" : "alert"} size={18} /></span><span className="confirmed-time">{timeLabel(latestPayment.receivedAt)}</span><span className="latency-tag"><Icon name="clock" size={12} /> {(latestPayment.confirmLatencyMs / 1000).toFixed(1)}s</span></div><h4>{latestPayment.status === "ilegible" ? "Aviso no reconocido" : latestPayment.status === "dudoso" ? "Revisa este pago" : "¡Pago confirmado!"}</h4><div className="confirmed-amount">{money(latestPayment.amount)}</div><p>{latestPayment.status === "ilegible" ? "Verifica el movimiento directamente en tu banco." : `Con ${latestPayment.bank} · ${latestPayment.sender}`}</p><div className="read-aloud"><span className="read-icon"><Icon name="sound" size={14} /></span><span>{latestPayment.status === "confirmado" ? lastVoiceText || amountWords(latestPayment.amount) : "Verifica este movimiento en tu banco"}</span></div><div className="original-notice"><small>AVISO ORIGINAL DEL BANCO</small><p>{latestPayment.rawText}</p></div></div></> : <div className="empty-payment"><span className="empty-icon"><Icon name="sound" size={24} /></span><strong>Esperando tu primer cobro</strong><p>Haz un pago de prueba desde el celular del cliente.</p></div>}
                  <div className="day-list-head"><strong>Movimientos de hoy</strong><span>{confirmed.length} pagos</span></div><div className="payment-list">{todayPayments.slice(0, 4).map((payment) => <div className="payment-row" key={payment.id}><span className={`payment-bank-icon bank-${BANKS.indexOf(payment.bank)}`}><Icon name="check" size={15} /></span><span className="payment-info"><strong>{payment.sender}</strong><small>{payment.bank} · {timeLabel(payment.receivedAt)}</small></span><span className={`payment-money ${payment.status !== "confirmado" ? "money-warning" : ""}`}>{payment.status === "confirmado" ? "+ " : "! "}{money(payment.amount)}</span></div>)}</div>
                </>}
                {activeView === "resumen" && <div className="screen-view"><div className="screen-view-title"><span>RESUMEN DE HOY</span><h4>Tu caja, clara.</h4></div><div className="summary-metrics"><div><small>TOTAL QR</small><strong>{money(total)}</strong></div><div><small>PAGOS</small><strong>{confirmed.length}</strong></div><div><small>PROMEDIO</small><strong>{money(average)}</strong></div></div><div className="chart-card"><div className="chart-title"><strong>Cobros por banco</strong><small>Bs · hoy</small></div>{bankTotals.map((item) => <div className="hbar-row" key={item.bank}><span>{item.bank.replace("Banco ", "")}</span><div><i style={{ width: `${(item.value / maxBank) * 100}%` }} /></div><strong>{item.value.toFixed(0)}</strong></div>)}</div><div className="chart-card"><div className="chart-title"><strong>Actividad por hora</strong><small>pagos · hoy</small></div><div className="hour-chart">{hourTotals.map((item) => <div className="hour-column" key={item.label}><span style={{ height: `${Math.max(6, (item.count / maxHour) * 76)}px` }} /><small>{item.label.slice(0, 2)}</small></div>)}</div></div><div className="metric-pair"><span>Confirmados &lt; 5s <strong>{fastRate}% <small>simulado</small></strong></span><span>Lectura correcta <strong>{accurateRate}% <small>simulado</small></strong></span></div><button className="button button-green full-button" onClick={() => { setCashTotal(""); setCloseResult(null); setShowCloseModal(true); }}>Cerrar caja <Icon name="arrow" size={16} /></button></div>}
                {activeView === "alertas" && <div className="screen-view"><div className="screen-view-title"><span>VERIFICACIÓN</span><h4>¿Ya llegó el pago?</h4></div><p className="screen-help">Compara el monto que dice el cliente con los avisos de los últimos 5 minutos.</p><form className="verify-form" onSubmit={verifyPayment}><label htmlFor="verify-amount">Monto que indica el cliente</label><div className="amount-field compact"><span>Bs</span><input id="verify-amount" type="number" min="0.01" step="0.01" value={verAmount} onChange={(event) => setVerAmount(event.target.value)} required placeholder="0.00" /></div><label htmlFor="verify-sender">Nombre <span>(opcional)</span></label><input className="plain-input" id="verify-sender" value={verSender} onChange={(event) => setVerSender(event.target.value)} placeholder="Nombre del cliente" /><button className="button button-dark full-button" type="submit">Verificar un pago <Icon name="arrow" size={16} /></button></form>{verification && <div className={`verification-result result-${verification.kind}`} role="status"><Icon name={verification.kind === "confirmed" ? "check" : verification.kind === "mismatch" ? "alert" : "info"} size={19} /><span>{verification.message}</span></div>}<div className="scenario-title">PRUEBA UN ESCENARIO</div><div className="scenario-buttons"><button onClick={() => runScenario("fake")}><span className="scenario-icon scenario-red"><Icon name="alert" size={15} /></span><span>Cliente muestra captura <small>sin pago real</small></span><Icon name="arrow" size={15} /></button><button onClick={() => runScenario("duplicate")}><span className="scenario-icon scenario-yellow"><Icon name="info" size={15} /></span><span>Pago duplicado <small>mismo monto y cliente</small></span><Icon name="arrow" size={15} /></button><button onClick={() => runScenario("unknown")}><span className="scenario-icon scenario-gray"><Icon name="info" size={15} /></span><span>Aviso desconocido <small>formato no reconocido</small></span><Icon name="arrow" size={15} /></button></div><div className="alert-list-head">Alertas recientes <span>{alerts.length}</span></div>{alerts.length ? alerts.slice(0, 5).map((alert) => <div className={`alert-item alert-${alert.kind}`} key={alert.id}><span className="alert-item-icon"><Icon name={alert.kind === "error" ? "alert" : "info"} size={16} /></span><span><strong>{alert.title}</strong><small>{alert.detail}</small></span><time>{timeLabel(alert.time)}</time></div>) : <div className="no-alerts">Todo en orden por ahora.</div>}</div>}
                {activeView === "ajustes" && <div className="screen-view"><div className="screen-view-title"><span>CONFIGURACIÓN</span><h4>A tu manera.</h4></div><div className="settings-card"><div className="settings-icon"><Icon name="sound" size={18} /></div><div><strong>Confirmación por voz</strong><small>Escucha el monto al recibir un pago.</small></div><button className={`switch ${voiceEnabled ? "switch-on" : ""}`} role="switch" aria-checked={voiceEnabled} aria-label="Activar confirmación por voz" onClick={() => voiceEnabled ? setVoiceEnabled(false) : activateSound()}><span /></button></div>{!voiceEnabled && <button className="button button-green full-button" onClick={activateSound}>Activar sonido <Icon name="sound" size={16} /></button>}{voiceEnabled && <p className="settings-hint">La voz se reproduce en español cuando el navegador la admite. Prueba el audio al realizar un pago.</p>}<div className="settings-disclaimer"><Icon name="shield" size={17} /><span>Esta demo no se conecta a ningún banco, no lee notificaciones reales ni solicita claves.</span></div></div>}
              </div>
              <nav className="bottom-nav" aria-label="Secciones de CobroYa">{([ ["hoy", "Hoy", "bag"], ["resumen", "Resumen", "chart"], ["alertas", "Alertas", "shield"], ["ajustes", "Ajustes", "info"]] as Array<[View, string, string]>).map(([view, label, icon]) => <button className={activeView === view ? "nav-active" : ""} key={view} onClick={() => setActiveView(view)} aria-current={activeView === view ? "page" : undefined}><span className="nav-icon"><Icon name={icon} size={18} />{view === "alertas" && alerts.length > 0 && <i />}</span><span>{label}</span></button>)}</nav>
            </div><div className="merchant-home-indicator" /></div>
          </section>
        </div>
        <div className="demo-controls"><button className="control-link" onClick={loadSamples}><span>＋</span>Cargar datos de ejemplo <small>(12 pagos)</small></button><span className="control-separator" /><button className="control-link reset-link" onClick={resetDemo}><span>↺</span>Reiniciar demo</button><span className="demo-control-note"><i /> Los cambios se guardan en este dispositivo</span></div>
      </div></section>

      <section className="price-section wrap" id="precio"><div className="price-copy"><span className="eyebrow">SIMPLE Y TRANSPARENTE</span><h2>Una tarifa clara.<br /><span>Cada tienda, a su ritmo.</span></h2><p>Sin comisión por transacción. Sin sorpresas al final del día.</p></div><div className="price-card"><div className="price-label">PRECIO ESTIMADO POR TIENDA</div><div className="price-number"><span>USD</span> 4 <small>/ mes</small></div><div className="price-validation"><span>✳</span> Precio por validar</div><div className="price-divider" /><p>Confirma pagos que ya llegaron.<br /><strong>Sin tocar tu dinero.</strong></p></div><div className="price-decoration">Bs.</div></section>

      <footer className="footer"><div className="wrap footer-top"><a className="brand footer-brand" href="#inicio"><span className="brand-mark"><Icon name="sound" size={18} /></span><span>CobroYa<span className="brand-period">.</span></span></a><p>Más atención para lo que importa:<br /><strong>tu gente, tu tienda, tu día.</strong></p><a className="back-top" href="#inicio">Volver arriba ↑</a></div><div className="wrap footer-bottom"><span>© 2026 CobroYa · Demo de producto</span><span className="footer-demo"><i /> Demo con datos simulados. Los nombres de bancos son ficticios.</span></div></footer>

      {showCloseModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCloseModal(false); }}><section className="close-modal" role="dialog" aria-modal="true" aria-labelledby="close-title"><button className="modal-close" onClick={() => setShowCloseModal(false)} aria-label="Cerrar">×</button><span className="modal-icon"><Icon name="chart" size={21} /></span><span className="panel-kicker">CIERRE DE CAJA</span><h3 id="close-title">Cuadra tu día.</h3><p>Total confirmado por QR: <strong>{money(total)}</strong></p><form onSubmit={(event) => { event.preventDefault(); setCloseResult(Number(cashTotal) - total); }}><label htmlFor="cash-total">Total que anotaste a mano</label><div className="amount-field"><span>Bs</span><input autoFocus id="cash-total" type="number" min="0" step="0.01" value={cashTotal} onChange={(event) => setCashTotal(event.target.value)} placeholder="0.00" required /></div><button className="button button-green full-button" type="submit">Comparar totales</button></form>{closeResult !== null && <div className={`close-result ${Math.abs(closeResult) < 0.01 ? "close-match" : "close-diff"}`} role="status"><strong>{Math.abs(closeResult) < 0.01 ? "¡Caja cuadrada!" : closeResult > 0 ? "Hay más en caja" : "Falta en caja"}</strong><span>{Math.abs(closeResult) < 0.01 ? "El registro manual coincide con tus pagos QR." : `Diferencia de ${money(Math.abs(closeResult))} ${closeResult > 0 ? "por encima" : "por debajo"} del total QR.`}</span></div>}</section></div>}
    </main>
  );
}
