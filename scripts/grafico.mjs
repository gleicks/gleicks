// Redesenha o gráfico de contribuições (assets/atividade-*.svg) e o texto alternativo no README.
// Uso: GITHUB_TOKEN=... node scripts/grafico.mjs
// glifos.json traz os contornos da fonte Manrope (SIL Open Font License), para o texto ficar igual em qualquer aparelho.
import fs from 'node:fs';

const LOGIN = 'gleicks';
const MESES = 6;
const raiz = new URL('../', import.meta.url);
const glifos = JSON.parse(fs.readFileSync(new URL('scripts/glifos.json', raiz), 'utf8'));
const cor = { painel: '#0b1729', linha: '#24364f', eixo: '#35506e', menta: '#58efbe', texto: '#f3f7fd', suave: '#aab9cc' };
const idiomas = {
  pt: {
    meses: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
    titulo: 'Contribuições recentes', nota: 'Por mês, incluindo repositórios privados',
    data: (a, m, d) => `Até ${d}/${m}/${a}`,
    alt: (lista, total) => `Contribuições por mês, incluindo repositórios privados: ${lista}. Total: ${total}.`,
  },
  en: {
    meses: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    titulo: 'Recent contributions', nota: 'Per month, private repositories included',
    data: (a, m, d) => `As of ${idiomas.en.meses[m - 1]} ${Number(d)}, ${a}`,
    alt: (lista, total) => `Contributions per month, private repositories included: ${lista}. Total: ${total}.`,
  },
};

// Dia de hoje no Brasil e os últimos meses do calendário, do mais antigo ao atual.
const [ano, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).split('-');
const janela = Array.from({ length: MESES }, (_, i) =>
  new Date(Date.UTC(Number(ano), Number(mes) - MESES + i, 1)).toISOString().slice(0, 7));

const resposta = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: `query($login:String!,$de:DateTime!,$ate:DateTime!){user(login:$login){contributionsCollection(from:$de,to:$ate){
      contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
    variables: { login: LOGIN, de: `${janela[0]}-01T00:00:00Z`, ate: new Date().toISOString() },
  }),
});
const corpo = await resposta.json();
if (!resposta.ok || corpo.errors) throw new Error(`GitHub respondeu ${resposta.status}: ${JSON.stringify(corpo.errors ?? corpo)}`);

const soma = Object.fromEntries(janela.map((m) => [m, 0]));
for (const semana of corpo.data.user.contributionsCollection.contributionCalendar.weeks)
  for (const d of semana.contributionDays)
    if (d.date.slice(0, 7) in soma) soma[d.date.slice(0, 7)] += d.contributionCount;
const valores = Object.values(soma);
const total = valores.reduce((a, b) => a + b, 0);
console.log(soma, 'total', total);

// Um mês já fechado não encolhe a ponto de sumir. Se isso acontecer, as contribuições privadas foram ocultadas no perfil.
const guardado = new URL('scripts/contribuicoes.json', raiz);
const antes = fs.existsSync(guardado) ? JSON.parse(fs.readFileSync(guardado, 'utf8')) : {};
for (const m of janela)
  if ((antes[m] ?? 0) >= 10 && soma[m] < antes[m] / 2)
    throw new Error(`${m} caiu de ${antes[m]} para ${soma[m]}. Confira se "Private contributions" continua ativo no perfil. O gráfico não foi alterado.`);

const largura = (s, z, w) => [...s].reduce((n, c) => n + glifos[w][c][0] * z / 1000, 0);
const texto = (s, x, y, z, w, fill, lado = 'inicio') => {
  if (lado === 'fim') x -= largura(s, z, w);
  if (lado === 'meio') x -= largura(s, z, w) / 2;
  let saida = `<g fill="${fill}">`;
  for (const c of s) {
    if (c !== ' ') saida += `<path transform="translate(${x.toFixed(2)} ${y}) scale(${z / 1000})" d="${glifos[w][c][1]}"/>`;
    x += glifos[w][c][0] * z / 1000;
  }
  return `${saida}</g>`;
};

const estilo = '.b{transform-box:fill-box;transform-origin:50% 100%;animation:b .9s cubic-bezier(.2,.65,.3,1) backwards}@keyframes b{from{transform:scaleY(0)}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
let readme = fs.readFileSync(new URL('README.md', raiz), 'utf8');

for (const [lingua, t] of Object.entries(idiomas)) {
  const w = 412, h = 250, base = 205, passo = (w - 40) / MESES, maior = Math.max(...valores, 1);
  let s = `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="16" fill="${cor.painel}" stroke="${cor.linha}"/>`
    + texto(t.titulo, 20, 36, 17, 700, cor.texto) + texto(String(total), w - 20, 40, 28, 800, cor.texto, 'fim')
    + texto(t.nota, 20, 57, 13, 500, cor.suave) + `<path d="M20 ${base + .5}H${w - 20}" stroke="${cor.eixo}"/>`;
  valores.forEach((v, i) => {
    const alto = v / maior * 108, x = 20 + passo * i + passo / 2 - 14, y = base - alto, r = Math.min(4, alto);
    if (v) s += `<path class="b" style="animation-delay:${i * 80}ms" fill="${cor.menta}" d="M${x} ${base}V${(y + r).toFixed(1)}q0-${r} ${r}-${r}h${28 - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>`;
    s += texto(String(v), x + 14, y - 8, 13, 700, cor.texto, 'meio')
      + texto(t.meses[Number(janela[i].slice(5)) - 1], x + 14, base + 20, 13, 500, cor.suave, 'meio');
  });
  s += texto(t.data(ano, mes, dia), w - 20, 241, 10.5, 500, cor.suave, 'fim');
  fs.writeFileSync(new URL(`assets/atividade-${lingua}.svg`, raiz),
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 10}" viewBox="0 -5 ${w} ${h + 10}" role="img"><title>${t.titulo}</title><style>${estilo}</style>${s}</svg>\n`);

  const alt = t.alt(valores.map((v, i) => `${t.meses[Number(janela[i].slice(5)) - 1]} ${v}`).join(', '), total);
  const img = new RegExp(`(<img src="assets/atividade-${lingua}\\.svg"[^>]*alt=")[^"]*(")`);
  if (!img.test(readme)) throw new Error(`Imagem atividade-${lingua}.svg não encontrada no README.`);
  readme = readme.replace(img, (_, a, b) => a + alt + b);
}
fs.writeFileSync(new URL('README.md', raiz), readme);
fs.writeFileSync(guardado, `${JSON.stringify(soma, null, 2)}\n`);
