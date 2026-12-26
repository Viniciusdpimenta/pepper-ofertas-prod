// As categorias seguem o catálogo validado em observação na VPS.
const regras = (
[
[
"Fora",
"auto",
"\\b(?:automotiv\\w*|v floc|vonixx|carro|radiador|pneus?|dashcam|camera veicular)\\b"
],
[
"Fora",
"festas",
"\\b(?:carnaval|abadas?|fantasias?)\\b"
],
[
"Fora",
"destilados",
"\\b(?:whisk\\w*|vodka|gin|cachaca|tequila|rum|conhaque)\\b"
],
[
"Fora",
"games",
"\\b(?:game pass|steam|playstation plus|jogo (?:de |para )?(?:ps[45]|xbox|pc|switch))\\b"
],
[
"Fora",
"perifericos_pc",
"^(?!.*\\b(?:notebook|celular|smartphone|iphone|galaxy|tablet|ipad|tv|televisor|smartwatch|impressora)\\b).*\\b(?:mousepads?|mouse pad|mouses?|teclados?|ssds?|nvme|hd externo|hdd|memoria ram|ddr[45]|placa de video|placa mae|rtx ?\\d|gtx ?\\d|radeon|ryzen|processador(?:es)? (?:intel|amd)|core i[3579]|gabinete gamer|gabinete (?:atx|mid|mini|pc)|water cooler|air cooler|ventoinha.{0,20}gabinete|fonte (?:atx|\\d{3,4}w)|headsets? gamer|monitor(?:es)? gamer|webcams?|roteador(?:es)?|hub usb|mesa digitalizadora)\\b"
],
[
"Mercado",
"condimentos",
"\\b(?:hellmann|maionese|ketchup|molho barbecue|mostarda)\\b"
],
[
"Pets",
"alimentacao",
"\\b(?:racao|petisco para caes|whiskas|pedigree)\\b"
],
[
"Pets",
"cuidados",
"\\b(?:pets?|gatos?|caes|cachorros?|areia higienica|tapete higienico)\\b"
],
[
"Bebês",
"cuidados",
"\\b(?:babysec|lenco umedecido|buba aventuras|cosco kids|moises safety|adesivo de citronela infantil)\\b"
],
[
"Crianças",
"diversao",
"\\b(?:fisher price|movebrinca|jogo detetive|bolas de vinil|pista carrinho|boneco funko)\\b"
],
[
"Beleza",
"rosto",
"\\b(?:demaquilantes?|celimax|retinal|avene|cuidados da pele|corretivo natura|glosslicious|franciny|cleansing oil)\\b"
],
[
"Beleza",
"barba",
"\\b(?:barbear|aparador(?: de pelos| de barba| multigroom| britania| philips| mondial| eletrico))\\b"
],
[
"Beleza",
"boca",
"\\b(?:toyadent|pasta de dente)\\b"
],
[
"Limpeza",
"utensilios",
"\\b(?:esponja magica|escova eletrica.{0,10}limpeza)\\b"
],
[
"Casa",
"reparos",
"\\b(?:veda porta|parafusadeira|furadeira|jogo de chaves|caixa de ferramentas|puxador para moveis|cuba (?:gourmet|de apoio)|filtro de linha|fechadura inteligente|campainha|mangueira jardim|refletor led|sacos a vacuo)\\b"
],
[
"Papelaria",
"artes",
"\\b(?:giz de cera|faber castell|noites brancas)\\b"
],
[
"Tecnologia",
"dispositivos",
"\\b(?:apple watch|echo show|cabo usb|smart tag)\\b"
],
[
"Bebês",
"higiene",
"\\b(?:fraldas?|pampers|huggies|lencos umedecidos)\\b"
],
[
"Bebês",
"alimentacao",
"\\b(?:mamadeiras?|chupetas?|avent|mordedor)\\b"
],
[
"Bebês",
"maternidade",
"\\b(?:bebe[s]?|maternidade|berco|carrinho de passeio|cadeirinha.{0,40}(?:isofix|0 a 36|safety 1st|auto))\\b"
],
[
"Crianças",
"moda",
"\\b(?:infanti[ls]|infantis|juvenil|menino|menina)\\b"
],
[
"Crianças",
"educativos",
"\\b(?:quebra cabeca|jogo de memoria|massinha|jogo de tabuleiro|jogo de cartas)\\b"
],
[
"Crianças",
"brinquedos",
"\\b(?:brinquedos?|lego|bonecas?|bonecos?|funko|barbie|hot wheels|pelucia|carrinho controle|toyster|piscina inflavel|figura articulada|peppa pig|baby alive|dinossauro.{0,20}controle|pistola de agua|livrinho)\\b"
],
[
"Cama e banho",
"cama",
"\\b(?:jogo de cama|lencol|lencois|edredom|colcha|travesseiros?|fronha[s]?|cobre leito|cobertor|manta de casal|protetor de colchao)\\b"
],
[
"Cama e banho",
"banho",
"\\b(?:toalhas? (?:de )?(?:banho|rosto|banho)|roupao|jogo de toalhas)\\b"
],
[
"Cama e banho",
"mesa",
"\\b(?:toalha de mesa|pano[s]? de prato)\\b"
],
[
"Limpeza",
"roupas",
"\\b(?:sabao|amaciante|lava roupas|percarbonato|omo|downy)\\b"
],
[
"Limpeza",
"higiene",
"\\b(?:papel higienico|papel toalha|sacos? de lixo)\\b"
],
[
"Limpeza",
"pisos",
"\\b(?:mop|vassoura|rodo|pano de chao|(?:pano|flanela|esfregao|refil).{0,18}microfibra|microfibra.{0,18}(?:limpeza|chao|vidro|cozinha))\\b"
],
[
"Limpeza",
"geral",
"\\b(?:desinfetante|detergente|sanitario|desengordurante|agua sanitaria|escova de limpeza|esponja de aco|limpador(?:es)?|coala)\\b"
],
[
"Acessórios",
"bolsas",
"\\b(?:mochilas?|bolsas?(?! (?:de |para |transporte |porta |organizadora de )?ferramentas?)|shoulder bag|tote bag|clutch|necessaire[s]?|carteiras?|lancheira)\\b"
],
[
"Acessórios",
"oculos",
"\\b(?:oculos (?:sol|de sol|feminino|masculino|unissex|de grau|para vista cansada|vista cansada|descanso|luz azul|leitura|presbiopia)|armacao(?: de oculos)?)\\b"
],
[
"Acessórios",
"joias",
"\\b(?:brincos?|colar|pulseira life|semijoias?|bijuterias?|joias? de moda|fivela de lenco|pingente|anel de prata)\\b"
],
[
"Acessórios",
"cabelo",
"\\b(?:tiaras?|piranhas? de cabelo|presilhas?|elasticos? de cabelo|scrunchies?)\\b"
],
[
"Acessórios",
"outros",
"\\b(?:cintos?(?! de seguranca| automotiv| de ferramentas| para ferramenta)|lencos?(?! umedecid| de papel| descartav| demaquilant| antisseptic)|echarpes?|pashminas?|relogios?(?! de parede| despertador| de ponto| de mesa)|mala de viagem|frasqueira|bone|chapeu)\\b"
],
[
"Calçados",
"esporte",
"\\b(?:tenis|chuteiras?)\\b"
],
[
"Calçados",
"verao",
"\\b(?:sandalias?|rasteirinhas?|chinelos?|havaianas|papetes?|tamancos?)\\b"
],
[
"Calçados",
"casual",
"\\b(?:sapatilhas?|botas?|coturno|mocassim|mules?|anabela|slip on|calce facil|sapatos?|pantufas?|sapat[e]nis|scarpin|palmilhas?)\\b"
],
[
"Casa",
"organizacao",
"\\b(?:organizador\\w*|sapateiras?|suporte de parede|porta temperos|porta shampoo|porta maquiagem|cestos?|cabides?|divisoria de gaveta|suporte de banheiro|nichos?|escorredor de louca)\\b"
],
[
"Casa",
"lavanderia",
"\\b(?:varal|saco de lavagem)\\b"
],
[
"Casa",
"iluminacao",
"\\b(?:lampadas?|luminaria|lustre|plafon|pisca led|fita led|regua de energia|extensao eletrica|tomadas?)\\b"
],
[
"Casa",
"utilidades",
"\\b(?:torneira|lixeira|ducha|saboneteira|ganchos?|vedador|fita (?:adesiva )?de vedacao|prendedores?|aromatizador|difusor de ambiente|mata mosquito|repelente)\\b"
],
[
"Cozinha",
"airfryer",
"\\b(?:(?:forma|forro|papel|silicone|acessorios?).{0,22}air ?fryer)\\b"
],
[
"Cozinha",
"mesa",
"\\b(?:jogo americano|bandejas? de bambu|maquina biscoiteira|avental|jogo[s]? (?:de )?(?:copos|facas|pratos|talheres)|aparelho de jantar|tacas?|canecas?|copos?|pratos?|sousplat|faqueiro|tigelas?|petisqueira|travessas?)\\b"
],
[
"Cozinha",
"conservacao",
"\\b(?:potes?|marmitas?|garrafa[s]? (?:termica[s]?|de agua|inox|modus|stanley|esportiva)|seladora|porta capsulas)\\b"
],
[
"Eletroportáteis",
"cafe",
"\\b(?:cafeteira nescafe|cafeteira eletrica|cafeteira expresso|chaleira eletrica|nespresso essenza)\\b"
],
[
"Eletroportáteis",
"cozinha",
"\\b(?:air ?fryer|fritadeira|batedeira|liquidificador|mixer|sanduicheira|panela eletrica|processador de alimentos|multiprocessador|mini processador|grill eletrico)\\b"
],
[
"Eletroportáteis",
"limpeza",
"\\b(?:aspirador|ferro de passar|vaporizador)\\b"
],
[
"Eletroportáteis",
"conforto",
"\\b(?:ventilador|climatizador|umidificador|purificador|bebedouro)\\b"
],
[
"Cozinha",
"preparo",
"\\b(?:panelas?|frigideira[s]?|cacarola|utensilios|ralador|cortador de legumes|facas?|tabua de corte|forma de silicone|triturador|talheres|coador|cafeteira manual|bowl|espatula|balanca digital|churrasco|moedor(?:es)? (?:eletricos?|de pimenta|de sal))\\b"
],
[
"Beleza",
"aparelhos",
"\\b(?:secador de cabelo|chapinha|escova secadora|modelador de cachos|escova alisadora)\\b"
],
[
"Beleza",
"perfumaria",
"\\b(?:perfumes?|parfum|edp|edt|deo colonia|colonia|body splash|floratta|eau de toilette)\\b"
],
[
"Beleza",
"pele",
"\\b(?:hidratante|serum|facial|corporal|protetor solar|skincare|cerave|principia|nivea|darrow|gel de limpeza|creme (?:para maos|intensivo|hidratante|facial|corporal)|esfoliante|retinol)\\b"
],
[
"Beleza",
"cabelo",
"\\b(?:capilar\\w*|cabelos?|shampoo|condicionador|hidratacao|matizador|tintura|frizz|leave in|revlon uniq|elseve|pantene|wella|cadiveu|cacheados|hair mask|mascara.{0,22}(?:capilar|nutritiv|hidratac|reparac|abacate|fino)|escova progressiva)\\b"
],
[
"Beleza",
"maquiagem",
"\\b(?:batom|blush|maquiagem|cilios|rimel|gloss|delineador|corretivo facial|base liquida|base daily|tint cream|niina secrets|boca rosa|pince(?:l|is) (?:de maquiagem|duo)|agua micelar|tonico facial|paleta de sombras)\\b"
],
[
"Beleza",
"higiene",
"\\b(?:sabonete|absorventes?|dental|bucal|desodorante|laminas? de barbear|gillette|depila\\w*|cuticula|esmaltes?|manicure)\\b"
],
[
"Fitness",
"atividade",
"\\b(?:pasta de amendoim|bicicleta ergometrica|suplemento alimentar|cafeina|vitamina d3|meias esportivas|viseira puma)\\b"
],
[
"Fitness",
"roupas",
"\\b(?:top esportivo|moda fitness|conjunto fitness|shorts? fitness|macacao fitness)\\b"
],
[
"Fitness",
"nutricao",
"\\b(?:creatin[ae]|whey|glutamina|beta alanina|barra (?:de proteina|proteica)|pre treino|coqueteleira|hipercalorico)\\b"
],
[
"Fitness",
"treino",
"\\b(?:academia|halteres?|pilates|yoga|colchonete|musculacao|massageador|squeeze|elastico de treino|mini band|barra fixa)\\b"
],
[
"Moda masculina",
"vestuario",
"\\b(?:cuecas?|(?:camisas?|bermudas?|jaquetas?|camisetas?|calcas?|pijamas?|conjuntos?|shorts?|moletons?|blusas?|meias?|polos?|regatas?|casacos?|blazers?) (?:.{0,60} )?masculin[oa]s?)\\b"
],
[
"Moda feminina",
"roupas",
"\\b(?:bata feminina|top selene)\\b"
],
[
"Moda feminina",
"intima",
"\\b(?:sutias?|calcinhas?|camisolas?|baby dolls?|short dolls?|lingeries?|robes?|pijamas? (?:.{0,30} )?feminin[oa]s?|cintas? modeladoras?|modelador(?:a|es)? (?:corporal|cinta|calcinha|short|body|abdominal|feminino))\\b"
],
[
"Moda feminina",
"praia",
"\\b(?:biquinis?|trikinis?|maios? (?:.{0,20} )?feminin[oa]s?|saidas? de praia|cangas?)\\b"
],
[
"Moda feminina",
"vestidos",
"\\b(?:vestidos?|saias?|tubinho)\\b"
],
[
"Moda feminina",
"blusas",
"\\b(?:croppeds?|blusinhas?|blusas?|batas?|chemises?|regatas? (?:alcinha|.{0,35}bojo)|tomara que caia|ciganinha|bod(?:y|ies)(?!.{0,20}(?:splash|lotion|mist|bebe|infantil|recem nascido|spray|oil|creme|hidratante|care|wash|butter|milk))|top (?:faixa|alcinha|canelado|bojo|renda|cropped|suplex|lupo|trifil|selene)|(?:camisas?|camisetas?|regatas?|blazers?|polos?|tops?) (?:.{0,60} )?feminin[oa]s?)\\b"
],
[
"Moda feminina",
"calcas",
"\\b(?:pantalonas?|wide leg|mom jeans|leggings?|short saia|(?:shorts?|bermudas?) ciclista|calcas? (?:.{0,35} )?(?:alfaiataria|flare|pantacourt)|(?:calcas?|shorts?|bermudas?) (?:.{0,60} )?feminin[oa]s?)\\b"
],
[
"Moda feminina",
"conjuntos",
"\\b(?:plus size|moda evangelica|cardigas?|cardigans?|trench coat|sobretudo|(?:conjuntos?|macacao|macacoes) (?:.{0,60} )?feminin[oa]s?)\\b"
],
[
"Moda feminina",
"inverno",
"\\b(?:(?:jaquetas?|casacos?|moletons?) (?:.{0,60} )?feminin[oa]s?)\\b"
],
[
"Moda feminina",
"meias",
"\\b(?:meias? calcas?|meias? termicas?|(?:meias?|kits? (?:de |com )?(?:\\d+ )?meias?) (?:.{0,45} )?feminin[oa]s?)\\b"
],
[
"Moda feminina",
"estilos",
"\\b(?:(?:shorts?|calcas?|saias?|conjuntos?|bermudas?) (?:.{0,45} )?(?:cintura alta|alfaiataria)|(?:shorts?|conjuntos?) (?:.{0,35} )?(?:suplex|meia coxa|levanta bumbum))\\b"
],
[
"Moda",
"vestuario",
"\\b(?:camisetas?|camisas? (?:social|sociais|polo|linho|oversized|basica[s]?|manga|algodao|flanela|jeans|slim|casual)|polos? (?:basica[s]?|piquet|algodao|slim|casual|manga)|calcas? (?:jeans|cargo|social|alfaiataria|jogger|moletom|sarja|chino|tactel|wide|skinny|reta)|bermudas?|shorts?|jaquetas?|moletons?|blazers?|casacos?|sueter(?:es)?|tricots?|regatas?|pijamas?|conjuntos? (?:moletom|alfaiataria|social|casual|short|calca|blusa|top)|kits? (?:de |com )?(?:\\d+ )?meias?|meias? (?:soquete|cano|algodao|termicas?|invisivel|sapatilha|lupo|nike|adidas|puma|trifil|mash))\\b"
],
[
"Mercado",
"doces",
"\\b(?:goma gomets|chiclete|salgadinho|pringles|wafer)\\b"
],
[
"Mercado",
"bebidas",
"\\b(?:vinho|cerveja|espumante|suco|refrigerante|coca cola|agua de coco)\\b"
],
[
"Mercado",
"alimentos",
"\\b(?:arroz|feijao|azeite|macarrao|atum|maionese|ketchup|mix de nuts|chocolate[s]?|bombom|biscoito|snacks?|nutella|geleia|panet+one|chocotone|molho de tomate|acucar|farinha)\\b"
],
[
"Mercado",
"manha",
"^(?!.*\\b(?:aparelho de jantar|mesa posta|aparelho da|em cristal|conj(?:unto)? de xicaras?|jogo de xicaras?|xicaras?|bule|chaleira|moedor|cafeteira|garrafa termica)\\b).*\\b(?:cafe|leite|achocolatado|cereal|granola|capsulas de cafe)\\b"
],
[
"Papelaria",
"escola",
"^(?!.*\\b(?:tablet|ipad|smartphone|celular|galaxy tab|idea tab|labial|labios|contorno labial|sobrancelha|olhos|delineador|maquiagem|boca)\\b).*\\b(?:cadernos?|canetas?|lapis|papel sulfite|estojo escolar|marca texto|papelaria|borrachas?|fichario)\\b"
],
[
"Papelaria",
"ensino",
"\\b(?:alfabetizacao|material pedagogico|livros?|devocional|romance|carimbos?)\\b"
],
[
"Papelaria",
"escritorio",
"\\b(?:planner|agenda|etiquetas?|grampeador|calculadora|plastificadora)\\b"
],
[
"Móveis",
"moveis",
"\\b(?:guarda roupa[s]?|sapateira|estante|armario|escrivaninha|comoda|sofa|poltrona|mesa de jantar|cadeiras?|prateleiras?|cabeceira|colchao)\\b"
],
[
"Móveis",
"decoracao",
"\\b(?:cortinas?|tapetes?|passadeira|espelho|almofada[s]?|escultura|paineis decorativos|bandejas transparente decoracao|decorativ\\w*|quadros?|persiana)\\b"
],
[
"Eletrodomésticos",
"linha_branca",
"\\b(?:geladeira|refrigerador|freezer|lava e seca|maquina de lavar|fogao|cooktop|coifa|depurador de ar|forno|micro ?ondas|lava loucas|tanquinho|ar condicionado)\\b"
],
[
"Tecnologia",
"acessorios",
"\\b(?:capinha|pelicula|power bank|carregador|suporte para celular|fone[s]?|earbuds|jbl (?:wave|tune|flip|charge|go|partybox|boombox|cinema|live)|soundbar|caixa de som|smartwatch|bluetooth|estabilizador.{0,20}celular|gimbal)\\b"
],
[
"Tecnologia",
"informatica",
"\\b(?:notebook|impressora)\\b"
],
[
"Tecnologia",
"eletronicos",
"\\b(?:tv|televisor|4k hdr\\d*|qled|uhd|iphone|galaxy|smartphone|celular|tablet|alexa|echo dot|ipad|xbox|playstation|nintendo switch)\\b"
],
[
"Presentes",
"datas",
"\\b(?:bexiga metalizada|kit presente|lembrancinha|amigo secreto|natal|pascoa|presenteavel|dia das maes|dia dos pais|dia dos professores|aniversario)\\b"
]
] as const
).map(([categoria,subcategoria,regex])=>({categoria,subcategoria,regex:new RegExp(regex)}));
const prioridades = new Set<string>(["Acessórios", "Beleza", "Calçados", "Casa", "Cozinha", "Moda feminina"]);
const secundarias = new Set<string>(["Bebês", "Cama e banho", "Eletroportáteis", "Fitness", "Limpeza", "Moda", "Móveis"]);


const refinos: ReadonlyArray<readonly [string,string,RegExp]> = [
  ["Calçados","casual",/\b(?:pantufas?(?!.{0,20}(?:infanti[ls]|crianca|menino|menina|bebe)))\b/],
  ["Moda feminina","intima",/\b(?:cintas? modeladoras?|modelador(?:a|es)? (?:corporal|cinta|calcinha|short|body|abdominal|feminino))\b/],
  ["Beleza","pele",/\b(?:cicaplast|la roche posay|nativa spa|cuide se bem|brilho labial|ros[e] glow|removedor de maquiagem|escova modeladora|protetor diario|tangle teezer|quasar vision|malbec gold|natura ekos|lola cosmetics|shakira dance)\b/],
  ["Moda masculina","cuidados",/\b(?:barbeador|oneblade|relogio.{0,45}masculino)\b/],
  ["Bebês","alimentação",/\b(?:buba.{0,20}(?:potinhos|garrafinha)|hipoglos|creme preventivo de assaduras)\b/],
  ["Beleza","maquiagem",/\b(?:pincel (?:para |de )?(?:concavo|maquiagem|base|blush|po|sombra|delineador|esfumar|labios?|contorno)|lapis (?:de )?(?:contorno )?(?:labial|olho|olhos|sobrancelha|boca)|gloss labial|batom|corretivo|iluminador)\b/],
  ["Beleza","cabelo e pele",/\b(?:oleo (?:10 em 1|capilar|reparador|nutritivo)|creme de pentear|mascara (?:capilar|de nutricao|de hidratacao|de reconstrucao)|keune|siage|forever liss|bio extratus|moroccanoil|kerastase|body splash|gel higienizante|eudora instance|buba kit cuidados|lubrificante intimo|colageno hidrolisado|absolut repair)\b/],
  ["Moda","roupas",/\b(?:t ?shirts? oversized|kit com \d+ oversized|oversized (?:stretwear|streetwear|basica))\b/],
  ["Cozinha","utensílios",/\b(?:abridor de vinho|saca rolhas|xicaras?|assadeiras?|balanca (?:digital.{0,24})?cozinha|processador manual de alimentos|formas? (?:com tampa )?gelo|suqueira|chaleira bule|bule (?:de )?vidro|aparelho (?:de jantar|da l.?hermitage)|jogos? de jantar|mesa posta)\b/],
  ["Eletroportáteis","cozinha",/\b(?:torradeira|cafeteira espresso|espremedor eletrico)\b/],
  ["Cama e banho","cama",/\bcoberdrom\b/],
  ["Casa","utilidades",/\b(?:(?:kit (?:de )?)?acessorios para banheiro|cuba (?:gourmet|de marmore|(?:de |para )?(?:cozinha|banheiro|lavabo))|porta retrato)\b/],
  ["Beleza","maquiagem",/\b(?:base (?:alta cobertura|matte|velvet|glow|cushion|reboco|compacta|em bastao|maybelline|mac|ruby rose|vult|tracta|boca rosa|fran|bruna tavares)|maybelline.{0,30}base)\b/],
  ["Beleza","pele",/\b(?:bio oil|neutrogena|hydro boost)\b/],
  ["Beleza","perfumaria",/\b(?:body spray|natura (?:ilia|luna|essencial|una|kaiak|kriska|biografia|homem)|ilia natura)\b/],
  ["Beleza","cabelo",/\b(?:escovas? (?:vazadas?|termicas?|magicas?|desembaracadoras?|raquete|de cabelo)|cera fixadora|pomada modeladora)\b/],
  ["Acessórios","outros",/\bviseiras?(?! (?:de |para )?(?:capacete|moto)| fume| cristal)\b/],
  ["Moda","vestuario",/\bcalcas? (?:de |das )?(?:sarja|linho|alfaiataria|pantalona|jeans|cargo|social|moletom)\b/],
  ["Fitness","nutricao",/\b(?:pasta (?:de )?amendoim|omega 3|multivitaminico)\b/],
  ["Eletroportáteis","cozinha",/\b(?:moedor de cafe|maquina de fazer waffle|grill asteria|chaleira jarra eletrica|cafeteira (?:philco|oster|mondial)|ferro a vapor|panificadora(?: automatica)?)\b/],
  ["Eletrodomésticos","linha branca",/\b(?:mini adega|lavadora de roupas|secadora de roupas)\b/],
  ["Limpeza","lavanderia",/\b(?:dispenser para lavanderia)\b/],
  ["Limpeza","lavanderia",/\b(?:tira manchas|limpa mofo|removedor de mofo|pano reutilizavel|pastilha limpeza)\b/],
  ["Casa","utilidades",/\b(?:papel de parede|painel 3d.{0,22}parede|fechadura digital|porta grelha|bacia com caixa|refletores? led|fita dupla face)\b/],
  ["Móveis","móveis",/\b(?:jogo de quarto infantil com colchao|guarda roupa|penteadeira)\b/],
  ["Fitness","nutrição",/\b(?:wafer proteico|chocowheyfer proteico|go energy gel|suplemento.{0,30}treino)\b/],
  ["Acessórios","acessórios",/\b(?:cintos? feminin[oa]s?|elasticos.{0,28}bonitta)\b/],
  ["Moda masculina","vestuário",/\b(?:camisetas? (?:dry|estampad[ao])|bermuda termica|meias? soquete)\b/],
  ["Tecnologia","eletrônicos",/\b(?:gopro|video porteiro|camera seguranca|telefone sem fio|sandisk.{0,25}memoria interna|pilha alcalina)\b/],
  ["Mercado","alimentos",/\b(?:lingua de gato|chocottone|budweiser|coca cola|farofa|carne em conserva)\b/],
  ["Crianças","brinquedos",/\b(?:play doh|pokemon tcg|fidget toy|massa de modelar|buba risque e apague)\b/],
];


export function classificarComercial(titulo:string) {
  const texto=titulo.toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g,"")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-z0-9]+/g," ").trim();
  const refinado=refinos.find(([, , regex])=>regex.test(texto));
  const produto=refinado ? {categoria:refinado[0],subcategoria:refinado[1]} : regras.find(regra=>regra.regex.test(texto));
  if(!produto)return {categoria:"Revisão",subcategoria:"sem identificação",prioridade:"C"};
  const {categoria,subcategoria}=produto;
  if(/\b(masculin\w*|pour homme|for men|for man)\b/.test(texto) && !/\b(feminin\w*|unissex)\b/.test(texto))
    return {categoria,subcategoria,prioridade:"C"};
  const prioridade=subcategoria==="barba" || subcategoria==="reparos" || categoria==="Móveis" && subcategoria==="moveis"
    ? "C" : prioridades.has(categoria) ? "A" : secundarias.has(categoria) ? "B" : "C";
  return {categoria,subcategoria,prioridade};
}

export function pesoComercial(titulo:string,preco:number){
  if(!(preco>0&&preco<=250))return 0;
  const {categoria,prioridade}=classificarComercial(titulo);
  if(prioridade==="A"){
    if(categoria==="Moda feminina")return preco<=100?14:11;
    if(categoria==="Calçados"||categoria==="Acessórios")return preco<=100?12:9;
    return preco<=100?10:7;
  }
  if(prioridade==="B")return categoria==="Moda"?6:3;
  return 0;
}

const chamadas: Record<string,string> = {
  "Moda feminina":"👗 Achadinho de moda feminina",
  "Calçados":"👟 Achadinho de calçados",
  "Acessórios":"👜 Achadinho de acessórios",
  "Beleza":"💄 Achadinho de beleza",
  "Casa":"🏠 Achadinho para casa",
  "Cozinha":"🍳 Achadinho de cozinha",
  "Cama e banho":"🛏️ Achadinho de cama e banho",
  "Móveis":"🏠 Achadinho de decoração",
};

export function chamadaComercial(titulo:string,preco:number){
  if(!(preco>10&&preco<=250))return "";
  const {categoria,prioridade}=classificarComercial(titulo);
  return prioridade==="A" ? chamadas[categoria]||"" : "";
}


const foraDoFoco = new Set(["Mercado","Crianças","Papelaria","Presentes","Fora"]);

export function motivoForaDoFoco(titulo:string):string {
  const t=titulo.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  if(/\bbolsas? (?:de |para |transporte |porta |organizadora de )?ferramentas?\b/.test(t))return "Fora do foco da Pepper · Ferramentas";
  const {categoria,subcategoria}=classificarComercial(titulo);
  if(categoria==="Pets"){
    if(/\b(?:racoes?|racao|petiscos?|areia(?:s)? (?:higienica[s]?|sanitaria[s]?|para gatos?))\b/.test(t))return "";
    return "Pets · apenas ração, petiscos e areia";
  }
  if(categoria==="Crianças" && /\b(?:fraldas?|mamadeiras?|chupetas?|banheiras? para bebe|bolsa maternidade|body de bebe|body para bebe)\b/.test(t))return "";
  if(categoria==="Presentes" && !/\b(?:natal|arvore|bexiga|balao|baloes|lembrancinha|amigo secreto|pascoa|decoracao)\b/.test(t) && /\b(?:perfumes?|colonia|parfum|body splash|boticario|eudora|natura|rabanne|olympea|portinari|elysee|dior|chanel|prada|carolina herrera|lancome|hidratante|sabonete|maquiagem|shampoo|bolsa|relogio|skincare|beleza)\b/.test(t))return "";
  if(foraDoFoco.has(categoria))return "Fora do foco da Pepper · "+categoria;
  if(categoria==="Revisão"){
    if(/\b(?:papelaria|material escolar|livro[s]?|caderno[s]?|brinquedo[s]?|jogo de cartas|tabuleiro|pokemon tcg|baloes|artigos de festa|vinil confete|canetinhas?|moletom infantil|alimentos? para consumo)\b/.test(t))
      return "Fora do foco da Pepper";
    return "Categoria a conferir · título sem identificação";
  }
  return "";
}

