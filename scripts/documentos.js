// Documentos inventados para a demonstração. Cada item de "paginas" vira uma página do PDF.
// mapa: posição no mapa fictício (x de 40 a 440, y de 0 a 300).
const doc = (id, titulo, tipo, estudo, etapa, tema, empreendimento, municipio, data, validade, mapa, foto, paginas) =>
  ({ id, titulo, tipo, estudo, etapa, tema, empreendimento, municipio, data, validade, mapa, foto, paginas });

export const documentos = [
  doc('laudo-aves-sereno', 'Laudo de aves da Nascente do Sereno', 'Laudo', 'EIA', 'LP', 'fauna', 'Barragem do Sereno', 'Vale do Sereno', '2026-03-12', null, [280, 140], 'arara', [
    'Este laudo apresenta o levantamento de fauna feito em duas campanhas, uma na seca e outra na chuva. A equipe percorreu seis trilhas ao amanhecer e ao entardecer.',
    'Foram registradas 34 espécies de aves na área da nascente, entre elas a arara-azul e o tucano-toco. Três ninhos ativos ficam a menos de 50 metros da água.',
    'O laudo recomenda manter a faixa de proteção de 50 metros e suspender o corte de árvores durante a reprodução das aves, de agosto a dezembro.']),
  doc('laudo-mamiferos-lontras', 'Laudo de mamíferos da Mata das Lontras', 'Laudo', 'EIA', 'LP', 'fauna', 'Estrada Pedra Alta', 'Lagoa Funda', '2025-08-19', null, [95, 70], 'onca', [
    'O estudo usou doze armadilhas fotográficas durante 90 dias para registrar mamíferos de médio e grande porte.',
    'As câmeras registraram onça-pintada, tamanduá-bandeira, capivara e lobo-guará. A onça-pintada passou quatro vezes pelo mesmo ponto do corredor ecológico.',
    'Para reduzir atropelamentos, o laudo recomenda três passagens de fauna sob a estrada e cercas que conduzam os animais até elas.']),
  doc('laudo-peixes-corrego', 'Laudo de peixes do Córrego Claro', 'Laudo', 'RCA', 'LI', 'fauna', 'Pequena Central Córrego Claro', 'Boa Vereda', '2024-10-02', null, [180, 205], 'jacare', [
    'O levantamento de peixes foi feito em quatro pontos do Córrego Claro, acima e abaixo do trecho previsto para a obra.',
    'Foram encontradas 18 espécies nativas. Duas delas sobem o córrego para se reproduzir entre novembro e janeiro.',
    'A obra deve manter a passagem dos peixes aberta durante a subida. O monitoramento segue por dois anos.']),
  doc('parecer-fauna-sereno', 'Parecer sobre resgate de fauna no Vale do Sereno', 'Parecer', 'PCA', 'LI', 'fauna', 'Barragem do Sereno', 'Vale do Sereno', '2026-05-20', null, [320, 175], 'tucano', [
    'O parecer avalia o plano de resgate de fauna apresentado para a fase de instalação da barragem.',
    'O plano prevê equipe com biólogo e veterinário, mas não informa onde os animais feridos serão tratados. O item precisa ser completado.',
    'Conclusão: parecer favorável, com a condição de apresentar o contrato com o centro de tratamento antes do início do corte da vegetação.']),
  doc('laudo-vegetacao-sereno', 'Laudo de vegetação da Barragem do Sereno', 'Laudo', 'EIA', 'LP', 'vegetacao', 'Barragem do Sereno', 'Vale do Sereno', '2026-02-10', null, [255, 110], 'mata', [
    'A área estudada tem 42 hectares, com mata em estágio médio e avançado de recuperação.',
    'A supressão de vegetação prevista é de 6,5 hectares. Foram medidas 1.240 árvores, das quais 37 são de espécies ameaçadas.',
    'O replantio deve usar mudas de espécies nativas da própria bacia, na proporção de dez mudas por árvore retirada.']),
  doc('inventario-pedra-alta', 'Inventário florestal da Estrada Pedra Alta', 'Laudo', 'RCA', 'LI', 'vegetacao', 'Estrada Pedra Alta', 'Pedra Alta', '2025-04-15', null, [380, 110], 'pinheiros', [
    'O inventário florestal cobre a faixa de 12 quilômetros da futura estrada, com 30 parcelas de medição.',
    'O volume estimado de madeira é de 410 metros cúbicos. O ipê-amarelo e a aroeira são as espécies mais comuns.',
    'O traçado alternativo reduz a supressão de vegetação em 38% e evita a mata de encosta.']),
  doc('licenca-parque-vereda', 'Licença do Parque Boa Vereda', 'Licença', 'RCA', 'LO', 'vegetacao', 'Parque Boa Vereda', 'Boa Vereda', '2024-11-08', '2030-11-08', [150, 250], 'tuiuiu', [
    'Fica autorizada a operação do Parque Boa Vereda, com visitação de até 600 pessoas por dia.',
    'As árvores com ninhos de aves não podem ser podadas nem retiradas. A poda das demais depende de aviso com 15 dias de antecedência.',
    'O parque deve apresentar relatório anual com o número de visitantes e o estado da vegetação das trilhas.']),
  doc('plano-replantio-lontras', 'Plano de replantio da Mata das Lontras', 'Laudo', 'PCA', 'LI', 'vegetacao', 'Estrada Pedra Alta', 'Lagoa Funda', '2025-11-27', null, [120, 100], 'mata', [
    'O plano recupera 9 hectares de mata ciliar às margens do Rio das Lontras, em três anos.',
    'Serão plantadas 15 mil mudas de 60 espécies nativas. O plantio começa com as primeiras chuvas.',
    'A manutenção inclui controle de formigas, coroamento das mudas e reposição das que morrerem.']),
  doc('laudo-hidrico-lontras', 'Laudo hídrico da Cachoeira das Lontras', 'Laudo', 'RCA', 'LP', 'agua', 'Pequena Central Córrego Claro', 'Lagoa Funda', '2025-06-21', null, [70, 120], 'ariranha', [
    'O laudo mede a vazão e a qualidade da água em cinco pontos do Rio das Lontras durante doze meses.',
    'A nascente mantém vazão estável mesmo na seca e atrai aves migratórias. A qualidade da água foi boa em todas as coletas.',
    'A captação máxima recomendada é de 20% da vazão mínima. Acima disso, a cachoeira perde o volume que mantém a mata úmida.']),
  doc('licenca-captacao-vereda', 'Licença de captação de água da Boa Vereda', 'Licença', 'PCA', 'LO', 'agua', 'Pequena Central Córrego Claro', 'Boa Vereda', '2023-07-14', '2025-07-14', [200, 170], 'capivara', [
    'Fica autorizada a captação de água no Córrego Claro, com limite de 90 litros por segundo.',
    'O volume captado deve ser medido todos os dias e enviado ao órgão ambiental a cada três meses.',
    'A licença perde a validade se a captação ficar parada por mais de um ano.']),
  doc('parecer-agua-pedreira', 'Parecer sobre água na Pedreira do Morro Largo', 'Parecer', 'PCA', 'LO', 'agua', 'Pedreira do Morro Largo', 'Morro Largo', '2026-01-30', null, [400, 230], 'colinas', [
    'O parecer analisa os resultados de dois anos de monitoramento da água perto da pedreira.',
    'A turbidez passou do limite em três coletas, todas depois de chuva forte. A causa provável é a falta de limpeza das caixas de contenção.',
    'Recomenda-se limpar as caixas todo mês no período de chuva e repetir a coleta 24 horas depois de cada chuva forte.']),
  doc('licenca-barragem-sereno', 'Licença prévia da Barragem do Sereno', 'Licença', 'EIA', 'LP', 'agua', 'Barragem do Sereno', 'Vale do Sereno', '2026-06-18', '2031-06-18', [300, 120], 'mata', [
    'Fica aprovada a localização da Barragem do Sereno. Esta licença não autoriza o início da obra.',
    'O projeto deve respeitar a faixa de proteção da nascente e garantir a vazão mínima do rio abaixo da barragem.',
    'Antes da licença de instalação, a empresa deve apresentar o plano de resgate de fauna e o programa de replantio.']),
  doc('laudo-erosao-morro', 'Laudo de erosão do Morro Largo', 'Laudo', 'RCA', 'LO', 'solo', 'Pedreira do Morro Largo', 'Morro Largo', '2025-02-05', null, [420, 190], 'colinas', [
    'O laudo mapeia os pontos de erosão nas encostas do Morro Largo, com visita de campo e imagens de drone.',
    'Foram encontradas sete ravinas ativas. A maior tem 80 metros e avança em direção à estrada de acesso.',
    'As medidas recomendadas são canaletas de drenagem, barreiras de contenção e plantio de capim nativo nas encostas.']),
  doc('licenca-pedreira', 'Licença de operação da Pedreira do Morro Largo', 'Licença', 'PCA', 'LO', 'solo', 'Pedreira do Morro Largo', 'Morro Largo', '2022-09-12', '2026-09-12', [370, 250], 'colinas', [
    'Fica autorizada a extração de até 12 mil toneladas de rocha por mês na Pedreira do Morro Largo.',
    'As detonações só podem ocorrer em dias úteis, das 10h às 16h, com aviso aos moradores.',
    'A empresa deve recompor o solo e a vegetação das áreas já exploradas antes de abrir nova frente.']),
  doc('licenca-estrada', 'Licença de instalação da Estrada Pedra Alta', 'Licença', 'RCA', 'LI', 'solo', 'Estrada Pedra Alta', 'Pedra Alta', '2025-09-03', '2029-09-03', [350, 60], 'lobo', [
    'Fica autorizada a instalação da Estrada Pedra Alta, com 12 quilômetros, no traçado alternativo.',
    'A obra deve desviar da área de nascente e construir três passagens de fauna, nos quilômetros 3, 7 e 10.',
    'O solo retirado deve ficar em local plano, longe dos cursos de água, e ser reaproveitado nos aterros.']),
  doc('laudo-solo-vereda', 'Laudo de solo do Parque Boa Vereda', 'Laudo', 'RCA', 'LI', 'solo', 'Parque Boa Vereda', 'Boa Vereda', '2024-03-22', null, [110, 220], 'arvore', [
    'Foram feitas 14 sondagens para conhecer o solo do Parque Boa Vereda até 6 metros de profundidade.',
    'O solo é arenoso perto do córrego e argiloso na parte alta. O lençol freático aparece a 2 metros na área mais baixa.',
    'As trilhas da parte baixa devem ser suspensas em madeira para evitar compactação do solo e erosão.']),
];
