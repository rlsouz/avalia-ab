// --- 4. PAINEL GERAL (DASHBOARD) ---
async function carregarTodasMetricas() {
  try {
    const res = await fetch('/api/v1/dashboard/resumo');
    if (!res.ok) throw new Error("Falha ao consultar API de telemetria");
    const data = await res.json();

    const kpiAlunos = document.getElementById('kpi-alunos');
    const kpiPart = document.getElementById('kpi-participacao');
    const kpiPartSub = document.getElementById('kpi-participacao-sub');
    const kpiLp = document.getElementById('kpi-lp');
    const kpiMat = document.getElementById('kpi-mat');

    const totalEstudantes = Number(data.kpis.total_estudantes) || 0;
    if (kpiAlunos) kpiAlunos.textContent = totalEstudantes.toLocaleString('pt-BR');
    
    if (kpiPart) {
      if (totalEstudantes === 0) {
        kpiPart.textContent = "0.0%";
        if (kpiPartSub) kpiPartSub.innerHTML = '<span class="trend-up">●</span> Sem alunos avaliados no ciclo';
      } else {
        kpiPart.textContent = data.kpis.taxa_participacao || "0.0%";
        const valNum = parseFloat(data.kpis.taxa_participacao) || 0;
        if (kpiPartSub) {
          if (valNum >= 90) {
            kpiPartSub.innerHTML = '<span class="trend-up">+2.4%</span> Acima da meta do Compromisso Criança Alfabetizada';
          } else {
            kpiPartSub.innerHTML = '<span class="trend-up">●</span> Meta municipal: 90.0%';
          }
        }
      }
    }
    if (kpiLp) kpiLp.textContent = formatarNota(data.kpis.nota_media_lp ?? data.kpis.proficiencia_media_lp);
    if (kpiMat) kpiMat.textContent = formatarNota(data.kpis.nota_media_mat ?? data.kpis.proficiencia_media_mat);

    const containerAlertas = document.getElementById('lista-alertas-pedagogicos');
    if (containerAlertas && data.alertas_pedagogicos) {
      containerAlertas.innerHTML = '';
      data.alertas_pedagogicos.forEach(a => {
        const item = document.createElement('div');
        item.className = `alert-item ${a.tipo}`;
        item.innerHTML = `
          <div class="alert-item-header">
            <span>${a.titulo}</span>
            <span class="badge-status ${a.tipo === 'urgente' ? 'intervencao' : a.tipo === 'sucesso' ? 'concluida' : 'agendada'}">${a.tipo.toUpperCase()}</span>
          </div>
          <div class="alert-item-desc">${a.descricao}</div>
          <div class="alert-item-action">Ação Recomendada: ${a.acao}</div>
        `;
        containerAlertas.appendChild(item);
      });
    }

    const tbodyEscolas = document.getElementById('tabela-resumo-escolas');
    if (tbodyEscolas && data.top_escolas) {
      tbodyEscolas.innerHTML = '';
      data.top_escolas.forEach(esc => {
        const tr = document.createElement('tr');
        const notaLp = (esc.nota_media_lp !== undefined) ? esc.nota_media_lp : esc.proficiencia_lp;
        const notaMat = (esc.nota_media_mat !== undefined) ? esc.nota_media_mat : esc.proficiencia_mat;
        const media = (notaLp + notaMat) / 2;
        tr.innerHTML = `
          <td><strong>${esc.nome}</strong><br><small style="color: var(--text-dim);">${esc.bairro}</small></td>
          <td>${esc.total_alunos}</td>
          <td><strong style="color: var(--gov-primary);">${formatarNota(media)}</strong></td>
        `;
        tbodyEscolas.appendChild(tr);
      });
    }

    await renderizarGraficosDashboard();
    mostrarToast("Dados de Água Boa atualizados com sucesso!");
  } catch (err) {
    console.error("Erro ao carregar dados:", err);
  }
}

let alunosDashboardCache = [];

function atualizarGraficoEscolasDashboard(escolaFiltro = 'todas') {
  const grupos = {};
  alunosDashboardCache.forEach(a => {
    if (a.ausente) return;
    if (escolaFiltro !== 'todas' && (a.nome_escola || '').trim().toLowerCase() !== String(escolaFiltro || '').trim().toLowerCase()) return;
    const temLP = a.nota_lp !== null && a.nota_lp !== undefined;
    const temMAT = a.nota_mat !== null && a.nota_mat !== undefined;
    if (!temLP && !temMAT) return;
    const chave = (a.turma || 'Turma').trim();
    if (!grupos[chave]) grupos[chave] = { lpSum: 0, lpCnt: 0, matSum: 0, matCnt: 0 };
    if (temLP) { grupos[chave].lpSum += Number(a.nota_lp); grupos[chave].lpCnt += 1; }
    if (temMAT) { grupos[chave].matSum += Number(a.nota_mat); grupos[chave].matCnt += 1; }
  });

  const labels = Object.keys(grupos).sort();
  const dataLp = labels.map(k => grupos[k].lpCnt > 0 ? Number((grupos[k].lpSum / grupos[k].lpCnt).toFixed(1)) : 0);
  const dataMat = labels.map(k => grupos[k].matCnt > 0 ? Number((grupos[k].matSum / grupos[k].matCnt).toFixed(1)) : 0);

  const ctxHist = document.getElementById('chartEvolucaoHistorica');
  if (ctxHist) {
    if (chartHistorico) chartHistorico.destroy();
    chartHistorico = new Chart(ctxHist, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Língua Portuguesa',
            data: dataLp,
            backgroundColor: '#0284c7',
            borderRadius: 4,
            barThickness: 28
          },
          {
            label: 'Matemática',
            data: dataMat,
            backgroundColor: '#059669',
            borderRadius: 4,
            barThickness: 28
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#475569', font: { family: 'Outfit', size: 12, weight: '600' } } }
        },
        scales: {
          y: { min: 0, max: 10, grid: { color: 'rgba(0,0,0,0.05)' }, ticks: { color: '#64748b' } },
          x: { grid: { display: false }, ticks: { color: '#64748b' } }
        }
      }
    });
  }
}

async function renderizarGraficosDashboard() {
  const [resAlunos, resEscolas] = await Promise.all([
    fetch('/api/v1/cadastros/alunos'),
    fetch('/api/v1/cadastros/escolas')
  ]);
  if (resAlunos.ok) {
    alunosDashboardCache = await resAlunos.json();
    const selEscola = document.getElementById('dash-filtro-escola');
    if (selEscola) {
      const atual = selEscola.value || 'todas';
      let escolasUnicas = [];
      if (resEscolas.ok) {
        const listaEsc = await resEscolas.json();
        escolasUnicas = [...new Set(listaEsc.map(e => e.nome).filter(Boolean))].sort();
      } else {
        escolasUnicas = [...new Set(alunosDashboardCache.map(a => a.nome_escola).filter(Boolean))].sort();
      }
      selEscola.innerHTML = '<option value="todas">Todas as Escolas</option>' +
        escolasUnicas.map(e => `<option value="${e}">${e}</option>`).join('');
      if (escolasUnicas.includes(atual)) selEscola.value = atual;
      atualizarGraficoEscolasDashboard(selEscola.value);
    } else {
      atualizarGraficoEscolasDashboard('todas');
    }
  }

  const resNiveis = await fetch('/api/v1/relatorios/distribuicao-niveis');
  if (resNiveis.ok) {
    const nivData = await resNiveis.json();
    const ctxNiv = document.getElementById('chartDistribuicaoNiveis');
    if (ctxNiv) {
      if (chartNiveis) chartNiveis.destroy();
      chartNiveis = new Chart(ctxNiv, {
        type: 'doughnut',
        data: {
          labels: nivData.rotulos,
          datasets: [{
            data: nivData.lingua_portuguesa,
            backgroundColor: ['#e11d48', '#d97706', '#059669', '#0284c7'],
            borderColor: '#ffffff',
            borderWidth: 3
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: '#475569', font: { family: 'Outfit', size: 12, weight: '600' } } }
          },
          cutout: '68%'
        }
      });
    }
  }
}

