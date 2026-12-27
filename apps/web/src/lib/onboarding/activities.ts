import type { SearchOption } from "@/lib/search";

/**
 * Main activities offered in the search, by NAICS code. The names are in
 * Portuguese in every language, as the search is. Accents and capitals do not
 * matter in the keywords. A code that is not here can still be typed.
 */
export const ACTIVITIES: readonly SearchOption[] = [
  { value: "423990", label: "Comércio atacadista de outros bens duráveis", keywords: "importação exportação importadora exportadora trading atacado distribuidora revenda" },
  { value: "424990", label: "Comércio atacadista de outros bens não duráveis", keywords: "importação exportação importadora exportadora trading atacado distribuidora revenda" },
  { value: "425120", label: "Agentes e corretores do comércio atacadista", keywords: "importação exportação representante representação comercial intermediação comissão trading atacado" },
  { value: "423430", label: "Atacado de computadores e equipamentos de informática", keywords: "importação exportação comércio atacadista notebook celular impressora hardware eletrônicos distribuidora" },
  { value: "423450", label: "Atacado de equipamentos médicos e hospitalares", keywords: "comércio atacadista saúde hospital clínica cirúrgico odontológico distribuidora" },
  { value: "423610", label: "Atacado de material elétrico", keywords: "comércio atacadista fios cabos lâmpadas iluminação energia distribuidora" },
  { value: "423690", label: "Atacado de componentes eletrônicos", keywords: "comércio atacadista peças eletrônica chips semicondutores placas distribuidora" },
  { value: "423710", label: "Atacado de ferragens", keywords: "comércio atacadista ferramentas parafusos construção distribuidora" },
  { value: "423830", label: "Atacado de máquinas industriais", keywords: "comércio atacadista equipamentos indústria maquinário distribuidora" },
  { value: "423840", label: "Atacado de suprimentos industriais", keywords: "comércio atacadista insumos indústria embalagens epi distribuidora" },
  { value: "423120", label: "Atacado de peças para veículos", keywords: "comércio atacadista autopeças carros automóveis caminhão moto pneus distribuidora" },
  { value: "423310", label: "Atacado de madeira", keywords: "comércio atacadista madeireira compensado tábuas distribuidora" },
  { value: "424210", label: "Atacado de medicamentos", keywords: "comércio atacadista remédios farmácia farmacêutica cosméticos distribuidora" },
  { value: "424460", label: "Atacado de pescados", keywords: "comércio atacadista peixes frutos do mar camarão distribuidora" },
  { value: "424470", label: "Atacado de carnes", keywords: "comércio atacadista frigorífico bovina frango suína distribuidora" },
  { value: "424480", label: "Atacado de frutas e verduras", keywords: "comércio atacadista hortifruti legumes açaí polpa distribuidora" },
  { value: "424490", label: "Atacado de outros alimentos", keywords: "comércio atacadista comida bebidas café castanha mercearia distribuidora" },
  { value: "424510", label: "Atacado de grãos", keywords: "comércio atacadista soja milho arroz feijão cereais commodities distribuidora" },
  { value: "424690", label: "Atacado de produtos químicos", keywords: "comércio atacadista química limpeza plásticos distribuidora" },
  { value: "424910", label: "Atacado de insumos agrícolas", keywords: "comércio atacadista fertilizantes adubo sementes defensivos agro fazenda distribuidora" },
  { value: "488510", label: "Agenciamento de cargas", keywords: "frete despachante aduaneiro logística comércio exterior freight forwarder" },
  { value: "493110", label: "Armazenagem geral", keywords: "depósito armazém galpão estoque logística" },
  { value: "484121", label: "Transporte rodoviário de longa distância", keywords: "frete caminhão transportadora cargas logística" },
  { value: "541511", label: "Desenvolvimento de software sob encomenda", keywords: "programação aplicativo app sistema site tecnologia ti" },
  { value: "541512", label: "Projeto de sistemas de informática", keywords: "tecnologia ti software redes integração computação" },
  { value: "541611", label: "Consultoria em gestão", keywords: "empresarial administração negócios assessoria" },
  { value: "541614", label: "Consultoria em logística", keywords: "transporte processos distribuição assessoria" },
  { value: "541330", label: "Serviços de engenharia", keywords: "engenheiro projetos obras civil" },
  { value: "541810", label: "Agências de publicidade", keywords: "marketing propaganda mídia comunicação" },
  { value: "311920", label: "Fabricação de café e chá", keywords: "indústria torrefação erva mate" },
  { value: "321113", label: "Serrarias", keywords: "madeira madeireira indústria tábuas" },
  { value: "111335", label: "Cultivo de castanhas", keywords: "agricultura castanha do brasil do pará nozes amêndoas agro" },
  { value: "111110", label: "Cultivo de soja", keywords: "agricultura grãos fazenda plantio agro" },
  { value: "111150", label: "Cultivo de milho", keywords: "agricultura grãos fazenda plantio agro" },
  { value: "112111", label: "Criação de gado de corte", keywords: "pecuária boi bovinos fazenda agro" },
  { value: "236220", label: "Construção de prédios comerciais", keywords: "construtora obras engenharia civil edifícios" },
  { value: "561510", label: "Agências de viagens", keywords: "turismo passagens pacotes" },
  { value: "721110", label: "Hotéis", keywords: "hotel pousada hospedagem turismo" },
];
