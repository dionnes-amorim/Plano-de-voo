require('dotenv').config();

const express = require('express');
const path = require('path');
const helmet = require('helmet');

const app = express();
const PORT = Number(process.env.PORT || 10000);

const TIME_ZONE = 'America/Sao_Paulo';

const TON_POR_CONJ = 70;
const HORAS_HISTORICO = 7;
const HORIZONTE_PROJECAO = 3;
const INTERVALO_AJUSTE = 50;

const CONFIG_UNIDADES = {
  'MANDU': {
    nome: 'Mandu',
    sigla: 'UIM',
    nominal: 917,
    tipo: 'MOENDA',
    min: 650,
    gatilho: 12
  },

  'CRUZ ALTA': {
    nome: 'Cruz Alta',
    sigla: 'UICA',
    nominal: 900,
    tipo: 'DIFUSOR DUPLO',
    difusores: 2,
    min: 600,
    gatilho: 12
  },

  'SAO JOSE': {
    nome: 'São José',
    sigla: 'UISJ',
    nominal: 750,
    tipo: 'MOENDA',
    min: 550,
    gatilho: 12
  },

  'VERTENTE': {
    nome: 'Vertente',
    sigla: 'UIV',
    nominal: 500,
    tipo: 'DIFUSOR',
    min: 400,
    gatilho: 4
  },

  'TANABI': {
    nome: 'Tanabi',
    sigla: 'UIT',
    nominal: 710,
    tipo: 'MOENDA',
    min: 300,
    gatilho: 12
  }
};


// ======================================================
// CONFIGURAÇÃO DO SERVIDOR
// ======================================================

app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(express.json({
  limit: '10mb'
}));

app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    engine: 'ANALISE DETERMINISTICA',
    unidade: Object.keys(CONFIG_UNIDADES),
    tonPorConjunto: TON_POR_CONJ,
    horizonteProjecao: HORIZONTE_PROJECAO
  });
});


// ======================================================
// FUNÇÕES BÁSICAS
// ======================================================

function textoSeguro(valor, limite = 15000) {
  if (valor === null || valor === undefined) return '';

  return String(valor)
    .trim()
    .slice(0, limite);
}


function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}


function numeroBR(valor) {
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }

  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? valor : null;
  }

  let texto = String(valor)
    .trim()
    .replace(/\s/g, '')
    .replace(/[^\d,.-]/g, '');

  if (!texto || /^[-.,]+$/.test(texto)) {
    return null;
  }

  const ultimoPonto = texto.lastIndexOf('.');
  const ultimaVirgula = texto.lastIndexOf(',');

  if (ultimoPonto >= 0 && ultimaVirgula >= 0) {

    if (ultimaVirgula > ultimoPonto) {
      texto = texto
        .replace(/\./g, '')
        .replace(',', '.');
    } else {
      texto = texto.replace(/,/g, '');
    }

  } else if (ultimaVirgula >= 0) {

    texto = texto
      .replace(/\./g, '')
      .replace(',', '.');

  } else if (ultimoPonto >= 0) {

    if (/^-?\d{1,3}(\.\d{3})+$/.test(texto)) {
      texto = texto.replace(/\./g, '');
    }
  }

  const numero = Number(texto);

  return Number.isFinite(numero) ? numero : null;
}


function horaNumero(valor) {
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }

  const texto = String(valor).trim();

  const horario = texto.match(
    /(?:^|\D)([01]?\d|2[0-3])[:h]([0-5]\d)(?:\D|$)/i
  );

  if (horario) {
    return Number(horario[1]);
  }

  const horaSimples = texto.match(
    /^\s*([01]?\d|2[0-3])\s*(?:h)?\s*$/i
  );

  if (horaSimples) {
    return Number(horaSimples[1]);
  }

  return null;
}


function horaFormatada(hora) {
  if (hora === null || hora === undefined) {
    return '--:--';
  }

  const numero = Number(hora);

  if (!Number.isFinite(numero)) {
    return '--:--';
  }

  return `${String(numero).padStart(2, '0')}:00`;
}


function horaAtualSaoPaulo() {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());

  const parte = partes.find(p => p.type === 'hour');

  return parte ? Number(parte.value) : new Date().getHours();
}


function horaRelativa(hora, horaAtual) {
  let diferenca = (hora - horaAtual + 24) % 24;

  if (diferenca > 12) {
    diferenca -= 24;
  }

  return diferenca;
}


function media(valores) {
  const validos = valores.filter(v =>
    typeof v === 'number' && Number.isFinite(v)
  );

  if (!validos.length) return 0;

  return validos.reduce((total, valor) => total + valor, 0)
    / validos.length;
}


function arredondarInteiro(valor) {
  return Math.round(Number(valor) || 0);
}


function arredondarParaBaixo50(valor) {
  if (!Number.isFinite(valor)) return 0;

  return Math.floor(valor / INTERVALO_AJUSTE)
    * INTERVALO_AJUSTE;
}


function normalizarObservacao(valor) {
  return textoSeguro(valor, 5000)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}


// ======================================================
// IDENTIFICAÇÃO DA UNIDADE
// ======================================================

function identificarUnidade(texto) {
  const nome = normalizarTexto(texto);

  if (!nome) {
    throw new Error(
      'Não foi possível identificar a unidade. Informe a unidade ou sua sigla.'
    );
  }

  if (
    nome.includes('UIM') ||
    nome.includes('MANDU')
  ) {
    return {
      chave: 'MANDU',
      ...CONFIG_UNIDADES['MANDU']
    };
  }

  if (
    nome.includes('UICA') ||
    nome.includes('CRUZ ALTA')
  ) {
    return {
      chave: 'CRUZ ALTA',
      ...CONFIG_UNIDADES['CRUZ ALTA']
    };
  }

  if (
    nome.includes('UISJ') ||
    nome.includes('SAO JOSE')
  ) {
    return {
      chave: 'SAO JOSE',
      ...CONFIG_UNIDADES['SAO JOSE']
    };
  }

  if (
    nome.includes('UIV') ||
    nome.includes('VERTENTE')
  ) {
    return {
      chave: 'VERTENTE',
      ...CONFIG_UNIDADES['VERTENTE']
    };
  }

  if (
    nome.includes('UIT') ||
    nome.includes('TANABI')
  ) {
    return {
      chave: 'TANABI',
      ...CONFIG_UNIDADES['TANABI']
    };
  }

  throw new Error(
    'Unidade não identificada. Confira se o nome ou a sigla estão corretos.'
  );
}


// ======================================================
// NORMALIZAÇÃO DOS DADOS DA TELA POTENCIAL
// ======================================================

function normalizarPotencial(lista) {
  if (!Array.isArray(lista)) {
    return [];
  }

  return lista.map((item, indice) => {

    const hora = horaNumero(
      item.hora ?? item.horaNumero
    );

    const potencial = numeroBR(
      item.potencial ?? item.entrada
    );

    const moagem = numeroBR(
      item.moagem ?? item.saida
    );

    if (
      hora === null ||
      potencial === null ||
      potencial < 0
    ) {
      return null;
    }

    return {
      hora,
      potencial,
      moagem,
      indice
    };

  }).filter(Boolean);
}


// ======================================================
// EXTRAÇÃO DO HISTÓRICO REAL
// ======================================================

function obterHistoricoReal(lista, horaAtual) {

  const registros = lista.map(item => ({
    ...item,
    relativo: horaRelativa(item.hora, horaAtual)
  }));

  const historicoPorHora = new Map();

  registros.forEach(item => {

    const estaNoPassado =
      item.relativo <= 0 &&
      item.relativo >= -HORAS_HISTORICO;

    const possuiMoagemReal =
      item.moagem !== null &&
      item.moagem !== undefined;

    if (!estaNoPassado || !possuiMoagemReal) {
      return;
    }

    // Se houver repetição do horário, prevalece
    // o último registro recebido da tela.

    historicoPorHora.set(item.relativo, item);
  });

  const historico = Array.from(historicoPorHora.values())
    .sort((a, b) => b.relativo - a.relativo)
    .slice(0, 3)
    .sort((a, b) => a.relativo - b.relativo);

  if (historico.length < 3) {
    throw new Error(
      'A análise exige três horas históricas válidas, com entrada e saída preenchidas. Confira a hora atual e a tabela de potencial.'
    );
  }

  return historico;
}


// ======================================================
// EXTRAÇÃO DO POTENCIAL FUTURO
// ======================================================

function obterPotencialFuturo(lista, dados, horaAtual) {

  const potenciais = dados.potencialFuturo || {};

  const registrosPorHora = new Map();

  lista.forEach(item => {

    const relativo = horaRelativa(
      item.hora,
      horaAtual
    );

    if (
      relativo >= 1 &&
      relativo <= HORIZONTE_PROJECAO
    ) {
      registrosPorHora.set(relativo, item);
    }
  });

  const futuro = [];

  for (
    let indice = 1;
    indice <= HORIZONTE_PROJECAO;
    indice++
  ) {

    const chave = `h${indice}`;

    const valorInformado = potenciais[chave];

    let valor = null;

    if (
      valorInformado !== null &&
      valorInformado !== undefined &&
      String(valorInformado).trim() !== ''
    ) {

      valor = numeroBR(valorInformado);

      if (valor === null || valor < 0) {
        throw new Error(
          `O potencial futuro ${chave.toUpperCase()} possui um valor inválido.`
        );
      }
    }

    if (valor === null) {

      const registro = registrosPorHora.get(indice);

      if (registro) {
        valor = registro.potencial;
      }
    }

    // Não inventar valores para horas ausentes.
    // A projeção termina no último horário disponível.

    if (valor === null) {
      break;
    }

    futuro.push({
      hora: (horaAtual + indice) % 24,
      horaFormatada: horaFormatada(
        (horaAtual + indice) % 24
      ),
      potencial: valor,
      intervalo: indice
    });
  }

  if (!futuro.length) {
    throw new Error(
      'Não há potencial futuro disponível. Informe H1, H2 e H3 ou preencha as próximas horas na tabela de potencial.'
    );
  }

  return futuro;
}


// ======================================================
// PROJEÇÃO DO PÁTIO
// ======================================================

function projetarEstoque(
  estoqueAtual,
  futuro,
  moagemAtual,
  unidade,
  horaAtual
) {

  let estoque = estoqueAtual;

  let unidadeParada = moagemAtual === 0;

  let horaParadaProjetada = null;

  let menorEstoque = estoqueAtual;
  let maiorEstoque = estoqueAtual;

  let horaMenorEstoque = horaAtual;

  let primeiraHoraRisco = null;

  let horaVoltaIdeal = null;
  let estoqueNaVolta = null;

  const metaRetorno = unidade.gatilho + 10;

  if (
    unidadeParada &&
    estoque >= metaRetorno
  ) {
    horaVoltaIdeal = horaAtual;
    estoqueNaVolta = estoque;
  }

  const projecao = [];

  for (const linha of futuro) {

    const moagemProjetada = unidadeParada
      ? 0
      : moagemAtual;

    const saldoToneladas =
      linha.potencial - moagemProjetada;

    const variacaoEstoque =
      saldoToneladas / TON_POR_CONJ;

    let proximoEstoque =
      estoque + variacaoEstoque;

    // Uma unidade em operação não pode manter
    // estoque negativo. Ao zerar, ocorre a parada.

    if (
      !unidadeParada &&
      proximoEstoque <= 0
    ) {

      proximoEstoque = 0;

      unidadeParada = true;

      horaParadaProjetada = linha.hora;
    }

    estoque = Math.max(0, proximoEstoque);

    if (estoque < menorEstoque) {

      menorEstoque = estoque;

      horaMenorEstoque = linha.hora;
    }

    if (estoque > maiorEstoque) {
      maiorEstoque = estoque;
    }

    if (
      !primeiraHoraRisco &&
      !unidadeParada &&
      estoque < unidade.gatilho
    ) {
      primeiraHoraRisco = linha.hora;
    }

    if (
      moagemAtual === 0 &&
      horaVoltaIdeal === null &&
      estoque >= metaRetorno
    ) {
      horaVoltaIdeal = linha.hora;
      estoqueNaVolta = estoque;
    }

    projecao.push({
      hora: linha.hora,
      horaFormatada: linha.horaFormatada,

      potencial: linha.potencial,

      moagem: moagemProjetada,

      saldoToneladas,

      variacaoEstoque,

      estoqueProjetado: estoque,

      estoqueInteiro: Math.max(
        0,
        arredondarInteiro(estoque)
      ),

      unidadeParada
    });
  }

  return {
    projecao,

    menorEstoque,
    maiorEstoque,

    horaMenorEstoque,

    primeiraHoraRisco,

    horaParadaProjetada,

    horaVoltaIdeal,

    estoqueNaVolta,

    metaRetorno,

    paradaProjetada:
      horaParadaProjetada !== null,

    zonaRisco:
      menorEstoque < unidade.gatilho
  };
}


// ======================================================
// CÁLCULO DA MAIOR MOAGEM COMPATÍVEL COM O ESTOQUE
// ======================================================

function calcularMoagemSegura(
  estoqueAtual,
  futuro,
  unidade
) {

  let somaPotencial = 0;

  let maiorMoagemSegura = Infinity;

  for (let i = 0; i < futuro.length; i++) {

    somaPotencial += futuro[i].potencial;

    const horas = i + 1;

    const estoqueDisponivelToneladas =
      (estoqueAtual - unidade.gatilho)
      * TON_POR_CONJ;

    const moagemPermitida =
      (
        estoqueDisponivelToneladas +
        somaPotencial
      ) / horas;

    maiorMoagemSegura = Math.min(
      maiorMoagemSegura,
      moagemPermitida
    );
  }

  return maiorMoagemSegura;
}


// ======================================================
// ANÁLISE MATEMÁTICA DO CENÁRIO
// ======================================================

function calcularCenario(dados, unidade) {

  const estoqueDados = dados.estoque || {};

  const estoqueAtual = numeroBR(
    estoqueDados.atual
  );

  const moagemAtual = numeroBR(
    dados.moagemAtual
  );

  if (
    estoqueAtual === null ||
    estoqueAtual < 0
  ) {
    throw new Error(
      'Informe um estoque atual válido e não negativo.'
    );
  }

  if (
    moagemAtual === null ||
    moagemAtual < 0
  ) {
    throw new Error(
      'Informe uma moagem formalizada válida. Utilize zero quando a unidade estiver parada.'
    );
  }

  const horaInformada =
    dados.horaAtual !== null &&
    dados.horaAtual !== undefined &&
    String(dados.horaAtual).trim() !== '';

  const horaAtual = horaInformada
    ? horaNumero(dados.horaAtual)
    : horaAtualSaoPaulo();

  if (horaAtual === null) {
    throw new Error(
      'Hora atual inválida. Utilize o formato HH:00.'
    );
  }

  const potencial = normalizarPotencial(
    dados.potencial
  );

  if (potencial.length < 3) {
    throw new Error(
      'A tabela precisa conter pelo menos três registros válidos de potencial.'
    );
  }

  // Histórico real: somente as três últimas horas
  // disponíveis com entrada e saída preenchidas.

  const historico = obterHistoricoReal(
    potencial,
    horaAtual
  );

  // Futuro: H1, H2 e H3 ou próximas horas da tela.

  const futuro = obterPotencialFuturo(
    potencial,
    dados,
    horaAtual
  );

  const mediaHistPot = media(
    historico.map(r => r.potencial)
  );

  const mediaHistMoag = media(
    historico.map(r => r.moagem)
  );

  const mediaFuturoPot = media(
    futuro.map(r => r.potencial)
  );

  const saldoHistorico =
    mediaHistPot - mediaHistMoag;

  const saldoFuturo =
    mediaFuturoPot - moagemAtual;

  const estoqueH3 = numeroBR(
    estoqueDados.h3
  );

  const estoqueH2 = numeroBR(
    estoqueDados.h2
  );

  const estoqueH1 = numeroBR(
    estoqueDados.h1
  );

  const projetado = projetarEstoque(
    estoqueAtual,
    futuro,
    moagemAtual,
    unidade,
    horaAtual
  );

  const maiorMoagemSegura = calcularMoagemSegura(
    estoqueAtual,
    futuro,
    unidade
  );

  return {

    unidade,

    horaAtual,

    horaAtualFormatada: horaFormatada(
      horaAtual
    ),

    moagemAtual,

    usinaParada: moagemAtual === 0,

    estoque: {
      atual: estoqueAtual,

      h1: estoqueH1,
      h2: estoqueH2,
      h3: estoqueH3,

      variacao: estoqueH3 !== null
        ? estoqueAtual - estoqueH3
        : null
    },

    medias: {
      historicoPotencial: mediaHistPot,

      historicoMoagem: mediaHistMoag,

      saldoHistorico
    },

    potencialFuturo: {
      media: mediaFuturoPot,

      saldoFuturo,

      quantidadeHoras: futuro.length,

      h1: futuro[0]?.potencial ?? null,

      h2: futuro[1]?.potencial ?? null,

      h3: futuro[2]?.potencial ?? null,

      temFuturo: true
    },

    historico,

    futuro,

    projecaoEstoque: projetado.projecao,

    risco: {
      menorEstoque: projetado.menorEstoque,

      maiorEstoque: projetado.maiorEstoque,

      horaMenorEstoque:
        projetado.horaMenorEstoque,

      primeiraHoraRisco:
        projetado.primeiraHoraRisco,

      zonaRisco:
        projetado.zonaRisco,

      paradaProjetada:
        projetado.paradaProjetada,

      horaParadaProjetada:
        projetado.horaParadaProjetada
    },

    retorno: {
      horaVoltaIdeal:
        projetado.horaVoltaIdeal,

      estoqueNaVolta:
        projetado.estoqueNaVolta,

      metaRetorno:
        projetado.metaRetorno
    },

    maiorMoagemSegura
  };
}


// ======================================================
// DECISÃO OPERACIONAL
// ======================================================

function calcularRecomendacao(calc) {

  const unidade = calc.unidade;

  const moagemAtual = calc.moagemAtual;

  const estoqueAtual = calc.estoque.atual;

  const mediaFutura =
    calc.potencialFuturo.media;

  const mediaHistoricaMoagem =
    calc.medias.historicoMoagem;

  const inicio = calc.futuro[0].horaFormatada;

  const fim = calc.futuro[
    calc.futuro.length - 1
  ].horaFormatada;

  const estoqueFinal = calc.projecaoEstoque[
    calc.projecaoEstoque.length - 1
  ].estoqueProjetado;


  // ----------------------------------------------------
  // UNIDADE JÁ PARADA
  // ----------------------------------------------------

  if (calc.usinaParada) {

    const horaRetorno =
      calc.retorno.horaVoltaIdeal;

    if (
      horaRetorno !== null &&
      mediaFutura >= unidade.min
    ) {

      return {
        tipo: 'RETOMADA',

        moagemRecomendada: unidade.min,

        horaInicio: horaFormatada(horaRetorno),

        horaFim: fim,

        justificativa:
          'O estoque projetado alcança a condição estabelecida para avaliação da retomada.'
      };
    }

    return {
      tipo: 'AGUARDAR',

      moagemRecomendada: 0,

      horaInicio: inicio,

      horaFim: fim,

      justificativa:
        'O estoque projetado ainda não alcança a condição definida para indicar a retomada dentro do horizonte analisado.'
    };
  }


  // ----------------------------------------------------
  // VERIFICAÇÃO DE QUEDA E RISCO DE ESTOQUE
  // ----------------------------------------------------

  const projecao = calc.projecaoEstoque;

  let estoqueAnterior = estoqueAtual;

  let existeQueda = false;

  let existeRiscoFuturo = false;

  for (const linha of projecao) {

    if (
      linha.estoqueProjetado <
      estoqueAnterior - 0.01
    ) {
      existeQueda = true;
    }

    if (
      linha.estoqueProjetado <
      unidade.gatilho
    ) {
      existeRiscoFuturo = true;
    }

    estoqueAnterior = linha.estoqueProjetado;
  }

  const riscoParada =
    calc.risco.paradaProjetada;

  const precisaReduzir =
    (existeRiscoFuturo && existeQueda) ||
    riscoParada;


  // ----------------------------------------------------
  // RECOMENDAÇÃO DE REDUÇÃO
  // ----------------------------------------------------

  if (precisaReduzir) {

    const moagemSegura =
      arredondarParaBaixo50(
        calc.maiorMoagemSegura
      );

    const alvo = Math.max(
      unidade.min,
      moagemSegura
    );

    if (alvo < moagemAtual) {

      const riscoMesmoNaMinima =
        moagemSegura < unidade.min;

      return {
        tipo: 'REDUZIR',

        moagemRecomendada: alvo,

        horaInicio: inicio,

        horaFim: fim,

        riscoMesmoNaMinima,

        justificativa: riscoMesmoNaMinima
          ? 'Mesmo com a moagem na mínima operacional, a projeção indica possibilidade de atingir a zona de risco.'
          : 'A redução é necessária para preservar o estoque dentro do horizonte projetado.'
      };
    }

    if (moagemAtual > unidade.min) {

      return {
        tipo: 'REDUZIR',

        moagemRecomendada: unidade.min,

        horaInicio: inicio,

        horaFim: fim,

        riscoMesmoNaMinima: true,

        justificativa:
          'A recomendação é utilizar a mínima operacional, embora o cenário ainda apresente risco de redução do estoque.'
      };
    }

    return {
      tipo: 'MANTER_MINIMA_COM_RISCO',

      moagemRecomendada: unidade.min,

      horaInicio: inicio,

      horaFim: fim,

      riscoMesmoNaMinima: true,

      justificativa:
        'A unidade já está na mínima operacional e a projeção ainda indica risco de estoque.'
    };
  }


  // ----------------------------------------------------
  // RECOMENDAÇÃO DE AUMENTO
  // ----------------------------------------------------

  const potencialAcimaDaMoagem =
    mediaFutura > moagemAtual + 25 &&
    mediaFutura > mediaHistoricaMoagem + 25;

  const estoqueEmRecuperacao =
    estoqueFinal > estoqueAtual + 0.1;

  if (
    potencialAcimaDaMoagem &&
    estoqueEmRecuperacao
  ) {

    const potencialArredondado =
      arredondarParaBaixo50(mediaFutura);

    let alvo;

    // Quando já está na nominal, o potencial pode
    // justificar moagem acima da capacidade nominal
    // cadastrada, desde que o estoque permita.

    if (
      moagemAtual >= unidade.nominal
    ) {

      alvo = potencialArredondado;

    } else {

      alvo = Math.min(
        potencialArredondado,
        moagemAtual + 100
      );
    }

    const limiteSeguro =
      arredondarParaBaixo50(
        calc.maiorMoagemSegura
      );

    alvo = Math.min(
      alvo,
      limiteSeguro
    );

    if (alvo > moagemAtual) {

      return {
        tipo: 'AUMENTAR',

        moagemRecomendada: alvo,

        horaInicio: inicio,

        horaFim: fim,

        justificativa:
          'O potencial futuro supera a moagem atual e a projeção indica recuperação do estoque.'
      };
    }
  }


  // ----------------------------------------------------
  // MANUTENÇÃO DA MOAGEM
  // ----------------------------------------------------

  return {
    tipo: 'MANTER',

    moagemRecomendada: moagemAtual,

    horaInicio: inicio,

    horaFim: fim,

    justificativa:
      'O cenário projetado não apresenta condição suficiente para justificar aumento ou redução imediata da moagem.'
  };
}


// ======================================================
// IDENTIFICAÇÃO DAS CAUSAS DA OBSERVAÇÃO
// ======================================================

function identificarCausas(observacao) {

  const texto = normalizarTexto(observacao);

  return {
    manutencao:
      /MANUTEN|QUEBR|INDISPONIBILIDADE|EQUIPAMENTO PARADO|MAQUINA PARADA/.test(texto),

    mudanca:
      /MUDANCA|MUDAN|FINALIZACAO DE AREA|FINALIZANDO A AREA/.test(texto),

    chuvaSolo:
      /CHUVA|SOLO UMIDO|UMIDADE DO SOLO|SOLO MOLHADO/.test(texto),

    transporte:
      /CAMINHAO|CAMINHOES|TRANSPORTE|TROCA DE TURNO|CICLO|MALHADOR|CARRETA/.test(texto),

    rendimento:
      /BAIXA ENTREGA|BAIXO RENDIMENTO|BAIXA PRODUTIVIDADE|DEFICIT|DEFICIT DE ENTREGA|COTA PROJETADA|IMPUREZA|CANA DEITADA|CANA ACAMADA|CANA BISADA/.test(texto)
  };
}


// ======================================================
// TEXTO DA RECOMENDAÇÃO
// ======================================================

function montarTextoRecomendacao(calc, recomendacao) {

  const unidade = calc.unidade;

  const moagem = recomendacao.moagemRecomendada;

  const inicio = recomendacao.horaInicio;

  const fim = recomendacao.horaFim;

  const temMaisDeUmaHora =
    calc.futuro.length > 1;


  if (recomendacao.tipo === 'RETOMADA') {

    return (
      `Diante desse cenário, temos condição de avaliar a retomada da moagem com a mínima operacional de ${unidade.min} t/h a partir das ${inicio}, conforme a evolução do estoque e a disponibilidade de entrega.`
    );
  }


  if (recomendacao.tipo === 'AGUARDAR') {

    return (
      `Dessa forma, recomendamos manter a unidade parada neste momento, acompanhando a evolução da entrada de cana e reavaliando a retomada somente quando o estoque atingir a condição necessária.`
    );
  }


  if (recomendacao.tipo === 'REDUZIR') {

    let texto =
      `Dessa forma, recomendamos ajustar a moagem para ${moagem} t/h a partir das ${inicio}`;

    if (temMaisDeUmaHora) {
      texto += `, mantendo esse patamar até às ${fim}`;
    }

    texto += ', com reavaliação da entrega e do estoque a cada hora.';

    if (recomendacao.riscoMesmoNaMinima) {

      texto +=
        ` Mesmo com esse ajuste, será necessário acompanhar de perto o cenário, pois a projeção ainda indica risco de redução do estoque.`;
    }

    return texto;
  }


  if (
    recomendacao.tipo ===
    'MANTER_MINIMA_COM_RISCO'
  ) {

    return (
      `Diante desse cenário, recomendamos manter a moagem na mínima operacional de ${unidade.min} t/h, acompanhando a entrega e o estoque hora a hora, pois mesmo nessa condição ainda existe risco de redução do pátio.`
    );
  }


  if (recomendacao.tipo === 'AUMENTAR') {

    let texto =
      `Dessa forma, temos condição favorável para elevar a moagem para ${moagem} t/h a partir das ${inicio}`;

    if (temMaisDeUmaHora) {
      texto += `, com nova avaliação após às ${fim}`;
    }

    texto +=
      ', aproveitando o potencial de entrega estimado e mantendo o acompanhamento do pátio.';

    return texto;
  }


  return (
    `Diante desse cenário, recomendamos manter a moagem em ${moagem} t/h durante a projeção, acompanhando a evolução da entrada e reavaliando novos ajustes conforme o comportamento do estoque e do potencial das frentes.`
  );
}


// ======================================================
// MONTAGEM DO PARÁGRAFO DE PROJEÇÃO
// ======================================================

function montarParagrafoProjecao(calc, recomendacao) {

  const unidade = calc.unidade;

  const potencial = arredondarInteiro(
    calc.potencialFuturo.media
  );

  const moagem = arredondarInteiro(
    calc.moagemAtual
  );

  const estoqueMenor = Math.max(
    0,
    arredondarInteiro(
      calc.risco.menorEstoque
    )
  );

  const estoqueFinal = Math.max(
    0,
    arredondarInteiro(
      calc.projecaoEstoque[
        calc.projecaoEstoque.length - 1
      ].estoqueProjetado
    )
  );

  const horaMenor = horaFormatada(
    calc.risco.horaMenorEstoque
  );

  const horaFinal = calc.futuro[
    calc.futuro.length - 1
  ].horaFormatada;

  const paradaProjetada =
    calc.risco.paradaProjetada;


  let texto =
    `Conforme apresentado no gráfico acima, considerando o potencial estimado de aproximadamente ${potencial} t/h nas próximas ${calc.potencialFuturo.quantidadeHoras} horas, frente à moagem formalizada de ${moagem} t/h, a projeção indica que o pátio `;


  // Unidade já parada.

  if (calc.usinaParada) {

    texto +=
      `tende a evoluir de ${arredondarInteiro(calc.estoque.atual)} para aproximadamente ${estoqueFinal} conjuntos até às ${horaFinal}.`;

    if (calc.retorno.horaVoltaIdeal !== null) {

      texto +=
        ` O estoque poderá atingir a condição para avaliação da retomada às ${horaFormatada(calc.retorno.horaVoltaIdeal)}, considerando a entrada estimada das próximas horas.`;

    } else {

      texto +=
        ` Entretanto, dentro do horizonte projetado, ainda não há estoque suficiente para indicar com segurança a janela de retomada.`;
    }

    texto += ' ';

    texto += montarTextoRecomendacao(
      calc,
      recomendacao
    );

    return texto;
  }


  // Existe risco de parada.

  if (paradaProjetada) {

    const horaParada = horaFormatada(
      calc.risco.horaParadaProjetada
    );

    texto +=
      `tende a zerar às ${horaParada}, indicando risco de parada da unidade caso a moagem permaneça no patamar atual.`;

    texto += ' ';

    texto += montarTextoRecomendacao(
      calc,
      recomendacao
    );

    return texto;
  }


  // Cenário de risco de estoque.

  if (calc.risco.zonaRisco) {

    texto +=
      `pode chegar a aproximadamente ${estoqueMenor} conjuntos às ${horaMenor}, entrando na zona de risco da unidade.`;

    texto += ' ';

    texto += montarTextoRecomendacao(
      calc,
      recomendacao
    );

    return texto;
  }


  // Estoque atual abaixo do limite, mas com recuperação.

  if (
    calc.estoque.atual < unidade.gatilho &&
    estoqueFinal > calc.estoque.atual
  ) {

    texto +=
      `apresenta recuperação durante o horizonte analisado, evoluindo de ${arredondarInteiro(calc.estoque.atual)} para aproximadamente ${estoqueFinal} conjuntos até às ${horaFinal}.`;

    texto += ' ';

    texto += montarTextoRecomendacao(
      calc,
      recomendacao
    );

    return texto;
  }


  // Cenário sem risco imediato.

  texto +=
    `deve se manter entre aproximadamente ${estoqueMenor} e ${arredondarInteiro(calc.risco.maiorEstoque)} conjuntos, encerrando a projeção com ${estoqueFinal} conjuntos até às ${horaFinal}, sem indicação de risco imediato de parada.`;

  texto += ' ';

  texto += montarTextoRecomendacao(
    calc,
    recomendacao
  );

  return texto;
}


// ======================================================
// MONTAGEM DO PARÁGRAFO DE CAUSA
// ======================================================

function montarParagrafoCausa(observacao) {

  const obs = normalizarObservacao(observacao);

  if (!obs || obs.length < 3) {

    return (
      'O principal ponto de atenção da unidade está relacionado à variação na entrega entre as frentes, conforme indicado pelos números da análise.'
    );
  }

  const obsFormatada = obs.replace(/[.!?]+$/, '');

  return (
    `O principal ponto de atenção da unidade está relacionado às ocorrências registradas em campo: ${obsFormatada}.`
  );
}


// ======================================================
// MONTAGEM DO PARÁGRAFO DE AÇÃO OPERACIONAL
// ======================================================

function montarParagrafoAcao(observacao) {

  const obs = normalizarObservacao(observacao);

  if (!obs) {

    return (
      'Seguimos acompanhando o rendimento das frentes e reforçando o alinhamento com a supervisão da unidade para buscar a melhor condição de entrega.'
    );
  }

  const causas = identificarCausas(obs);

  const acoes = [];

  if (causas.manutencao) {

    acoes.push(
      'Estamos constantemente em contato com a manutenção da unidade para acompanhar a liberação dos equipamentos citados e alinhar a melhor estratégia de recuperação do potencial.'
    );
  }

  if (causas.mudanca) {

    acoes.push(
      'Também estamos alinhando o ciclo das frentes após a conclusão das mudanças, buscando recuperar o potencial de entrega o mais rápido possível.'
    );
  }

  if (causas.chuvaSolo) {

    acoes.push(
      'Estamos acompanhando as condições das áreas e as oportunidades de retomada, conforme a evolução da chuva e as avaliações de solo.'
    );
  }

  if (causas.transporte) {

    acoes.push(
      'Reforçamos o alinhamento com o CTT para normalizar o ciclo dos caminhões e melhorar a chegada de cana na unidade.'
    );
  }

  if (causas.rendimento) {

    acoes.push(
      'Solicitamos melhora no rendimento das frentes, buscando recuperar o potencial de entrega e reduzir o impacto na moagem.'
    );
  }

  if (!acoes.length) {

    acoes.push(
      'Estamos acompanhando o ponto informado junto à supervisão da unidade e alinhando as ações necessárias para melhorar a entrega.'
    );
  }

  return acoes.join(' ');
}


// ======================================================
// COMUNICADO FINAL
// ======================================================

function montarComunicado(dados, calc) {

  const unidade = calc.unidade;

  const observacao = normalizarObservacao(
    dados.comentarios
  );

  const recomendacao = calcularRecomendacao(calc);


  // ----------------------------------------------------
  // PARÁGRAFO 1 - SITUAÇÃO ATUAL E HISTÓRICO REAL
  // ----------------------------------------------------

  let paragrafo1 = '';

  if (calc.usinaParada) {

    paragrafo1 =
      `No momento, a moagem da unidade está parada, com pátio contabilizando ${arredondarInteiro(calc.estoque.atual)} conjuntos carregados. A média real de entrada das últimas 3 horas está em ${arredondarInteiro(calc.medias.historicoPotencial)} t/h, enquanto a moagem real média do mesmo intervalo foi de ${arredondarInteiro(calc.medias.historicoMoagem)} t/h.`;

  } else {

    paragrafo1 =
      `De momento, a moagem da unidade está formalizada em ${arredondarInteiro(calc.moagemAtual)} t/h, com um pátio contabilizando ${arredondarInteiro(calc.estoque.atual)} conjuntos carregados. A média real de entrada das últimas 3 horas está em ${arredondarInteiro(calc.medias.historicoPotencial)} t/h, enquanto a moagem real média foi de ${arredondarInteiro(calc.medias.historicoMoagem)} t/h.`;
  }


  // ----------------------------------------------------
  // PARÁGRAFO 2 - CAUSAS REAIS INFORMADAS
  // ----------------------------------------------------

  const paragrafo2 = montarParagrafoCausa(
    observacao
  );


  // ----------------------------------------------------
  // PARÁGRAFO 3 - PROJEÇÃO E DECISÃO DE MOAGEM
  // ----------------------------------------------------

  const paragrafo3 = montarParagrafoProjecao(
    calc,
    recomendacao
  );


  // ----------------------------------------------------
  // PARÁGRAFO 4 - AÇÃO OPERACIONAL
  // ----------------------------------------------------

  const paragrafo4 = montarParagrafoAcao(
    observacao
  );


  // ----------------------------------------------------
  // PARÁGRAFO 5 - FECHAMENTO FIXO
  // ----------------------------------------------------

  const paragrafo5 =
    'Seguimos acompanhando o cenário hora a hora junto à supervisão da unidade e reforçando o alinhamento com a indústria.';


  // ----------------------------------------------------
  // RESULTADO
  // ----------------------------------------------------

  const comunicado = [
    `*Comunicado ${unidade.sigla}*`,

    paragrafo1,

    paragrafo2,

    paragrafo3,

    paragrafo4,

    paragrafo5

  ].join('\n\n');

  return {
    texto: comunicado,
    recomendacao
  };
}


// ======================================================
// ENDPOINT PRINCIPAL
// ======================================================

app.post('/api/plano-voo', async (req, res) => {

  try {

    const dados = req.body || {};


    // --------------------------------------------------
    // VALIDAÇÃO DOS DADOS RECEBIDOS
    // --------------------------------------------------

    if (
      !Array.isArray(dados.potencial) ||
      !dados.potencial.length
    ) {

      return res.status(400).json({
        error:
          'Cole a tela de Análise de Potencial - tabela Hora a Hora Transporte.'
      });
    }


    if (
      dados.estoque?.atual === null ||
      dados.estoque?.atual === undefined ||
      String(dados.estoque.atual).trim() === ''
    ) {

      return res.status(400).json({
        error: 'Informe o estoque atual.'
      });
    }


    if (
      dados.moagemAtual === null ||
      dados.moagemAtual === undefined ||
      String(dados.moagemAtual).trim() === ''
    ) {

      return res.status(400).json({
        error:
          'Informe a moagem formalizada atual. Utilize zero se a unidade estiver parada.'
      });
    }


    // --------------------------------------------------
    // IDENTIFICAÇÃO DA UNIDADE
    // --------------------------------------------------

    const textoUnidade =
      dados.tabelaOriginal ||
      dados.unidade ||
      dados.sigla ||
      '';

    const unidade = identificarUnidade(
      textoUnidade
    );


    // --------------------------------------------------
    // CÁLCULO
    // --------------------------------------------------

    const calculos = calcularCenario(
      dados,
      unidade
    );


    // --------------------------------------------------
    // ANÁLISE OPERACIONAL
    // --------------------------------------------------

    const resultado = montarComunicado(
      dados,
      calculos
    );


    // --------------------------------------------------
    // LOG
    // --------------------------------------------------

    console.log(
      [
        '[PLANO DE VOO]',
        unidade.sigla,
        `Hora: ${calculos.horaAtualFormatada}`,
        `Moagem formalizada: ${calculos.moagemAtual}`,
        `Entrada real: ${calculos.medias.historicoPotencial.toFixed(0)}`,
        `Saída real: ${calculos.medias.historicoMoagem.toFixed(0)}`,
        `Potencial futuro: ${calculos.potencialFuturo.media.toFixed(0)}`,
        `Pátio atual: ${calculos.estoque.atual}`,
        `Pátio mínimo: ${calculos.risco.menorEstoque.toFixed(2)}`,
        `Recomendação: ${resultado.recomendacao.tipo}`,
        `Moagem recomendada: ${resultado.recomendacao.moagemRecomendada}`
      ].join(' | ')
    );


    // --------------------------------------------------
    // RESPOSTA
    // --------------------------------------------------

    return res.json({

      ok: true,

      texto: resultado.texto,

      comunicado: resultado.texto,

      unidade,

      calculos,

      recomendacao: resultado.recomendacao,

      motor: 'ANALISE DETERMINISTICA',

      usinaParada: calculos.usinaParada

    });

  } catch (erro) {

    console.error(
      '[ERRO PLANO DE VOO]',
      erro.message
    );

    return res.status(400).json({
      ok: false,
      error: erro.message
    });
  }
});


// ======================================================
// INICIALIZAÇÃO
// ======================================================

app.listen(PORT, '0.0.0.0', () => {

  console.log(
    `PLANO DE VOO CTT - ANALISE OPERACIONAL ATIVA - PORTA ${PORT}`
  );

});
