const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];
const requisicoes = new Map();
const duracao = new Map();

function registrar(metodo, rota, status, segundos) {
  const chave = JSON.stringify([metodo, rota, String(status)]);
  requisicoes.set(chave, (requisicoes.get(chave) || 0) + 1);

  let h = duracao.get(rota);
  if (!h) {
    h = { buckets: BUCKETS.map(() => 0), soma: 0, contagem: 0 };
    duracao.set(rota, h);
  }
  BUCKETS.forEach((limite, i) => {
    if (segundos <= limite) h.buckets[i]++;
  });
  h.soma += segundos;
  h.contagem++;
}

function gerar() {
  const l = [];

  l.push("# HELP http_requests_total Total de requisicoes HTTP");
  l.push("# TYPE http_requests_total counter");
  for (const [chave, valor] of requisicoes) {
    const [metodo, rota, status] = JSON.parse(chave);
    l.push('http_requests_total{method="' + metodo + '",route="' + rota + '",status="' + status + '"} ' + valor);
  }

  l.push("# HELP http_request_duration_seconds Duracao das requisicoes HTTP");
  l.push("# TYPE http_request_duration_seconds histogram");
  for (const [rota, h] of duracao) {
    BUCKETS.forEach((limite, i) => {
      l.push('http_request_duration_seconds_bucket{route="' + rota + '",le="' + limite + '"} ' + h.buckets[i]);
    });
    l.push('http_request_duration_seconds_bucket{route="' + rota + '",le="+Inf"} ' + h.contagem);
    l.push('http_request_duration_seconds_sum{route="' + rota + '"} ' + h.soma);
    l.push('http_request_duration_seconds_count{route="' + rota + '"} ' + h.contagem);
  }

  const cpu = process.cpuUsage();
  l.push("# HELP process_cpu_seconds_total Tempo total de CPU do processo");
  l.push("# TYPE process_cpu_seconds_total counter");
  l.push("process_cpu_seconds_total " + (cpu.user + cpu.system) / 1e6);

  l.push("# HELP process_resident_memory_bytes Memoria residente do processo");
  l.push("# TYPE process_resident_memory_bytes gauge");
  l.push("process_resident_memory_bytes " + process.memoryUsage().rss);

  return l.join("\n") + "\n";
}

module.exports = { registrar, gerar };
