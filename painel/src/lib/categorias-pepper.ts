export const categoriasPepper = ["Casa e utilidades", "Cozinha e gastronomia", "Organização", "Decoração", "Cama, mesa e banho", "Móveis e colchões", "Iluminação e elétrica básica", "Beleza e cosméticos", "Higiene e cuidado pessoal", "Perfumaria", "Moda feminina", "Moda masculina", "Acessórios e semijoias", "Tecnologia e eletrônicos", "Acessórios tecnológicos", "Eletrodomésticos", "Eletroportáteis", "Supermercado e despensa", "Limpeza doméstica", "Nutrição e suplementação regularizada", "Esportes e fitness", "Papelaria e estudos", "Escritório e home office", "Pets", "Bebês e maternidade", "Brinquedos e produtos infantis", "Lazer, viagem e camping", "Jardim e área externa", "Ferramentas e automotivo leve", "Presentes, festas e artesanato", "Hardware e componentes de computador", "Equipamentos gamer especializados", "Peças automotivas", "Peças e acessórios para motocicletas", "Ferramentas industriais", "Construção civil pesada", "Equipamentos fotográficos profissionais", "Instrumentos musicais", "Equipamentos comerciais", "Impressoras 3D", "Robótica", "Automação residencial avançada", "Equipamentos agrícolas", "Irrigação especializada", "Equipamentos de pesca", "Produtos náuticos", "Energia solar", "Equipamentos de soldagem", "Equipamentos de oficina", "Componentes eletrônicos", "Equipamentos de rede", "Equipamentos de áudio profissional", "Equipamentos de produção audiovisual", "Produtos para colecionadores", "Modelismo e aeromodelismo", "Máquinas de costura profissionais", "Equipamentos gastronômicos profissionais", "Equipamentos esportivos especializados", "Produtos técnicos de medição", "Refrigeração e climatização profissional"];
// Mesma ordem do catálogo original. As especializadas são avaliadas primeiro.
const termos=[
"garrafa|copo|caneca|varal|lixeira|utilidades|balde|vassoura|rodo",
"panela|frigideira|talheres|cozinha|prato|potes?|faca|assadeira|utensilios",
"organizador[a]?s?|organizacao|cabide|cestos?|prateleira",
"decoracao|tapete|quadros?|cortina|almofada",
"lencol|cobertor|toalha|travesseiro|edredom|fronha|roupa de cama",
"colchao|sofa|guarda roupa|mesa|cadeira|estante|armario",
"lampada|luminaria|tomada|filtro de linha|refletor",
"maquiagem|batom|blush|hidratante|serum|protetor solar|mascara capilar|cosmeticos",
"shampoo|condicionador|sabonete|fralda geriatrica|creme dental|desodorante|escova dental|absorvente",
"perfume|colonia|body splash",
"feminina|feminino|vestido|saia|blusa|sutia",
"masculina|masculino|cueca",
"bolsa|brinco|colar|relogio|pulseira|anel|semijoia|oculos|carteira",
"tv|televisao|smartphone|celular|iphone|galaxy|notebook|tablet|monitor|smartwatch|kindle|projetor",
"fone|carregador|cabo usb|mouse|teclado|power bank|capinha|suporte de celular",
"geladeira|refrigerador|freezer|fogao|lavadora|ar condicionado|micro ondas|lava e seca",
"liquidificador|air fryer|airfryer|fritadeira|cafeteira|ventilador|batedeira|sanduicheira|aspirador",
"cafe|arroz|feijao|azeite|leite|acucar|chocolate|biscoito|macarrao|refrigerante|achocolatado",
"detergente|amaciante|sabao|limpeza|desinfetante|lava roupas",
"whey|creatina|proteina|suplemento",
"academia|fitness|treino|corrida|esportivo|halter|tenis|bicicleta",
"papelaria|caderno|caneta[s]?|lapis|estojo|fichario|agenda|escolar|marca texto|mochila|livro|sulfite|borracha|planner",
"escritorio|home office|grampeador|impressora|calculadora",
"racao|pet|gato|cachorro|caes|gatos",
"fralda[s]?|bebe|mamadeira|chupeta|maternidade|lenco umedecido",
"brinquedo|infantil|boneca|lego|carrinho",
"viagem|camping|praia|piscina|mala|barraca",
"jardim|mangueira|vaso|plantas",
"parafusadeira|furadeira|chave de fenda|alicate|automotivo",
"artesanato|presente|festa|natal|aniversario",
"placa de video|placa mae|ssd|memoria ram|processador ryzen|geforce",
"gamer|gaming|water cooler","amortecedor|pastilha de freio|pneu","motocicleta|capacete","furadeira industrial|ferramenta industrial","betoneira|construcao pesada","camera profissional|dslr","violao|guitarra|piano|ukulele","balanca comercial|expositor comercial","impressora 3d","robotica|arduino","automacao residencial","trator|agricola","irrigacao","pesca|molinete","nautico|caiaque","painel solar|inversor solar","solda|soldagem","oficina|compressor de ar","capacitor|resistor","roteador|switch gigabit|repetidor wifi","mesa de som|audio profissional","filmadora|captura de video","colecionavel|colecionador","aeromodelismo|modelismo","costura industrial","forno industrial","equipamento esportivo profissional","multimetro|paquimetro","refrigeracao industrial|climatizacao profissional"
].map(t=>new RegExp("\\b(?:"+t+")\\b"));
export function categoriaPepper(titulo:string){
 const t=titulo.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ");
 for(const i of ordem) if(termos[i].test(t))return categoriasPepper[i];
 return "Descobertas";
}
const ordem=[...Array.from({length:30},(_,i)=>30+i),21,14,25,24,27,2,9,8,7,...Array.from({length:30},(_,i)=>i)];
