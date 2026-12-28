// Fotos do site. Animais só do Brasil, com espécie, lugar e autor conferidos na página da foto no Wikimedia Commons.
const commons = (nome) => `https://commons.wikimedia.org/wiki/File:${nome}`;
export const FOTOS = {
  arara: {
    arquivo: 'imagens/arara.webp', alt: 'Arara-azul comendo em um galho', foco: '50% 25%',
    animal: 'Arara-azul', especie: 'Anodorhynchus hyacinthinus', lugar: 'Pantanal',
    autor: 'Charles J. Sharp', licenca: 'CC BY-SA 4.0', link: commons('Hyacinth_macaw_(Anodorhynchus_hyacinthinus)_head.JPG'),
  },
  tucano: {
    arquivo: 'imagens/tucano.webp', alt: 'Tucano-toco em um galho', foco: '25% 40%',
    animal: 'Tucano-toco', especie: 'Ramphastos toco', lugar: 'Poconé, Mato Grosso',
    autor: 'Bernard Dupont', licenca: 'CC BY-SA 2.0', link: commons('Toco_Toucan_(Ramphastos_toco)_-_48153967707.jpg'),
  },
  onca: {
    arquivo: 'imagens/onca.webp', alt: 'Onça-pintada na margem de um rio', foco: '50% 40%',
    animal: 'Onça-pintada', especie: 'Panthera onca', lugar: 'Rio Três Irmãos, Pantanal, Mato Grosso',
    autor: 'Charles J. Sharp', licenca: 'CC BY-SA 4.0', link: commons('Jaguar_(Panthera_onca_palustris)_male_Three_Brothers_River_2.jpg'),
  },
  capivara: {
    arquivo: 'imagens/capivara.webp', alt: 'Capivara sentada na beira de um rio', foco: '50% 40%',
    animal: 'Capivara', especie: 'Hydrochoerus hydrochaeris', lugar: 'Rio São Lourenço, Pantanal, Mato Grosso',
    autor: 'Bernard Dupont', licenca: 'CC BY-SA 2.0', link: commons('Capybara_(Hydrochoerus_hydrochaeris)_(29027075252).jpg'),
  },
  jacare: {
    arquivo: 'imagens/jacare.webp', alt: 'Jacaré de boca aberta na margem', foco: '40% 50%',
    animal: 'Jacaré-do-pantanal', especie: 'Caiman yacare', lugar: 'Pantanal',
    autor: 'Charles J. Sharp', licenca: 'CC BY-SA 4.0', link: commons('Yacare_caiman_(Caiman_yacare)_2.jpg'),
  },
  tuiuiu: {
    arquivo: 'imagens/tuiuiu.webp', alt: 'Tuiuiú de pé em um campo', foco: '50% 12%',
    animal: 'Tuiuiú', especie: 'Jabiru mycteria', lugar: 'Pixaim, Poconé, Mato Grosso',
    autor: 'Bernard Dupont', licenca: 'CC BY-SA 2.0', link: commons('Jabiru_(Jabiru_mycteria)_(28811867721).jpg'),
  },
  ariranha: {
    arquivo: 'imagens/ariranha.webp', alt: 'Ariranha com a cabeça fora da água', foco: '60% 50%',
    animal: 'Ariranha', especie: 'Pteronura brasiliensis', lugar: 'Rio Três Irmãos, Mato Grosso',
    autor: 'Charles J. Sharp', licenca: 'CC BY-SA 4.0', link: commons('Giant_otter_(Pteronura_brasiliensis)_2.jpg'),
  },
  lobo: {
    arquivo: 'imagens/lobo.webp', alt: 'Lobo-guará no Pantanal', foco: '50% 40%',
    animal: 'Lobo-guará', especie: 'Chrysocyon brachyurus', lugar: 'Poconé, Mato Grosso',
    autor: 'William Stephens', licenca: 'CC BY 4.0', link: commons('Lobo-guará_(Chrysocyon_brachyurus)_en_el_Pantanal,_condado_de_Poconé,_Mato_Grosso,_Brasil.jpg'),
  },
  // Trabalho de campo: só mãos e equipamentos, sem ninguém identificável.
  campoFauna: {
    arquivo: 'imagens/campo-fauna.webp', alt: 'Armadilha fotográfica presa em uma árvore', assunto: 'Armadilha fotográfica',
    autor: "PJeganathan", licenca: 'CC BY-SA 4.0', link: commons('Camera_trap_for_detecting_the_Jerdon%27s_Courser_IMG_2324.jpg'),
  },
  campoAgua: {
    arquivo: 'imagens/campo-agua.webp', alt: 'Mão segurando um frasco com amostra de água', assunto: 'Amostra de água',
    autor: "Shenandoah  National Park from Virginia", licenca: 'Public domain', link: commons('Water_Quality_Testing_Activity_(35780644073).jpg'),
  },
  campoFlora: {
    arquivo: 'imagens/campo-flora.webp', alt: 'Fita métrica em volta de um tronco', assunto: 'Medida da árvore',
    autor: "NPS", licenca: 'Public domain', link: commons('Tree_Measurement_at_Purchase_Knob_(a875534a-fc64-4e15-b91a-0d10ff8dd20e).jpg'),
  },
  campoSolo: {
    arquivo: 'imagens/campo-solo.webp', alt: 'Buraco aberto no solo, com amostras e ferramentas ao lado', assunto: 'Amostra de solo',
    autor: "P.Ryan, CSIRO", licenca: 'CC BY 3.0', link: commons('CSIRO_ScienceImage_617_Excavated_Soil_Samples_and_Field_Equipment.jpg'),
  },
  mata: { arquivo: 'imagens/mata.webp', alt: 'Árvore grande com sol entre os galhos' },
  cachoeira: { arquivo: 'imagens/cachoeira.webp', alt: 'Cachoeira no meio da mata' },
  colinas: { arquivo: 'imagens/colinas.webp', alt: 'Morros cobertos de verde' },
  pinheiros: { arquivo: 'imagens/pinheiros.webp', alt: 'Trilha entre árvores altas' },
  arvore: { arquivo: 'imagens/arvore.webp', alt: 'Árvore em campo aberto' },
};
