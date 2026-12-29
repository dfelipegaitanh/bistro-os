import { EXCLUSIONS_BY_CATEGORY } from './cart.ts';

/**
 * Curated per-dish exclusions derived directly from each dish's recipe in lib/recipes/data/*.
 * Prevents nonsensical options (e.g. "Sin Piña" on dishes without pineapple, or onion/veggies on carnivore pizzas).
 */
export const EXCLUSIONS_BY_PRODUCT_ID: Record<string, string[]> = {
  // ---- HAMBURGUESAS CRIOLLAS (16) ----
  'bogotana-clasica': ['Sin Cebolla', 'Sin Tomate', 'Sin Lechuga', 'Sin Salsa Tártara'],
  'chicharronera-bbq': ['Sin Lechuga', 'Sin Salsa BBQ Panela', 'Sin Emulsión de Ajo', 'Sin Queso Mozzarella'],
  'paisa-montanera': ['Sin Huevo Criollo', 'Sin Plátano Maduro', 'Sin Hogao', 'Sin Queso Costeño'],
  'costena-smash': ['Sin Cebolla Crocante', 'Sin Tocineta', 'Sin Suero Costeño', 'Sin Queso Costeño'],
  'guayaba-queso-azul': ['Sin Queso Azul', 'Sin Reducción de Bocadillo', 'Sin Rúgula', 'Sin Tocineta'],
  'pollo-crispy-andina': ['Sin Pepinillos', 'Sin Coleslaw', 'Sin Mayonesa de Cilantro'],
  'llanera-mamona': ['Sin Chimichurri', 'Sin Mayonesa de Ají', 'Sin Yuca en Hilos', 'Sin Queso Siete Cueros'],
  'valluna-aborrajada': ['Sin Rúgula', 'Sin Tocineta', 'Sin Emulsión de Lulo', 'Sin Bocadillo'],
  'santandereana-cabro': ['Sin Cebolla Encurtida', 'Sin Tocineta', 'Sin Tártara Brava', 'Sin Queso Paipa'],
  'rolita-ajiaco': ['Sin Alcaparras', 'Sin Aguacate', 'Sin Chips de Papa Criolla', 'Sin Crema de Guascas'],
  'pacifico-encocada': ['Sin Salsa Encocada', 'Sin Alioli de Limón', 'Sin Crocante de Plátano', 'Sin Queso Mozzarella'],
  'boyacense-trucha-paipa': ['Sin Cebolla Larga', 'Sin Emulsión de Ajo', 'Sin Chips de Papa Criolla', 'Sin Queso Paipa'],
  'tolimense-lechona-crispy': ['Sin Cebolla Encurtida', 'Sin Ají de Tomate de Árbol', 'Sin Cuero Crocante', 'Sin Queso Doble Crema'],
  'huilense-asado-achiras': ['Sin Tomate Asado', 'Sin Salsa BBQ Panela', 'Sin Costra de Achiras', 'Sin Queso Campesino'],
  'cartagenera-posta-negra': ['Sin Cebolla Encurtida', 'Sin Suero Costeño', 'Sin Plátano en Tentación', 'Sin Queso Costeño'],
  'cafetera-chorizo-cafe': ['Sin Aros de Cebolla', 'Sin Lechuga', 'Sin Salsa BBQ Café', 'Sin Emulsión de Ajo'],

  // ---- PERROS CALIENTES SALVAJES (15) ----
  'callejero-monumental': ['Sin Piña Calada', 'Sin Salsa Tártara', 'Sin Salsa Rosada', 'Sin Papa Fosforito', 'Sin Tocineta'],
  'choricero-santarrosano': ['Sin Guacamole', 'Sin Pico de Gallo', 'Sin Suero Costeño', 'Sin Papa Ripio'],
  'sucio-desmechado': ['Sin Huevos de Codorniz', 'Sin Hogao', 'Sin Salsa de Ajo y Cilantro', 'Sin Queso Gratinado'],
  'maicito-gratinado': ['Sin Maíz Dulce', 'Sin Tocineta', 'Sin Papa Fosforito', 'Sin Salsa Cuatro Quesos'],
  'butifarra-queso': ['Sin Cebolla Encurtida', 'Sin Guasacaca', 'Sin Papa Ripio', 'Sin Queso Mozzarella'],
  'perro-llanero': ['Sin Guasacaca', 'Sin Yuca Ripio', 'Sin Queso Siete Cueros'],
  'perro-valluno': ['Sin Repollo Morado', 'Sin Emulsión de Lulo', 'Sin Platanitos Verdes', 'Sin Queso Doble Crema'],
  'perro-pastuso': ['Sin Ají de Maní', 'Sin Mote', 'Sin Papa Fosforito', 'Sin Queso Paipa'],
  'perro-tolimense': ['Sin Hogao', 'Sin Arveja Amarilla', 'Sin Cuero Crocante', 'Sin Queso Mozzarella'],
  'perro-cartagenero': ['Sin Cebolla Encurtida', 'Sin Suero Picante', 'Sin Salsa Encocada', 'Sin Papa Ripio'],
  'perro-paisa-chicharron': ['Sin Aguacate', 'Sin Plátano Maduro', 'Sin Hogao', 'Sin Salsa de Ajo y Cilantro'],
  'perro-santandereano-pepitoria': ['Sin Cebolla Encurtida', 'Sin Tártara Brava', 'Sin Papa Fosforito', 'Sin Queso Paipa'],
  'perro-rolo-ajiaco': ['Sin Alcaparras', 'Sin Aguacate', 'Sin Chips de Papa Criolla', 'Sin Crema de Guascas'],
  'perro-guajiro-friche': ['Sin Cebolla Encurtida', 'Sin Chimichurri', 'Sin Patacón Crocante', 'Sin Queso Costeño'],
  'perro-guayaba-tocineta': ['Sin Queso Azul', 'Sin Reducción de Bocadillo', 'Sin Emulsión de Ajo', 'Sin Papa Fosforito'],

  // ---- SALCHIPAPAS MONUMENTALES (16) ----
  'salchipapa-clasica': ['Sin Salsa Tártara', 'Sin Piña Calada', 'Sin Queso Mozzarella', 'Sin Páprika'],
  'salchipapa-bestia': ['Sin Suero Costeño', 'Sin Hogao', 'Sin Queso Costeño', 'Sin Butifarra'],
  'salchipapa-chicharronera': ['Sin Hogao', 'Sin Queso Campesino', 'Sin Limón'],
  'salchipapa-maicitos': ['Sin Maíz Dulce', 'Sin Tocineta', 'Sin Salsa Cuatro Quesos'],
  'salchipapa-guajira': ['Sin Cebolla Encurtida', 'Sin Guacamole', 'Sin Ají Ahumado', 'Sin Queso Costeño'],
  'salchipapa-llanera': ['Sin Guasacaca', 'Sin Bastones de Yuca', 'Sin Queso Siete Cueros'],
  'salchipapa-tolimense': ['Sin Ají de Tomate de Árbol', 'Sin Cuero Crocante', 'Sin Queso Mozzarella'],
  'salchipapa-paisa': ['Sin Morcilla', 'Sin Aguacate', 'Sin Huevos de Codorniz', 'Sin Hogao', 'Sin Plátano Maduro'],
  'salchipapa-marina': ['Sin Salsa Encocada', 'Sin Chips de Plátano', 'Sin Queso Mozzarella', 'Sin Limón'],
  'salchipapa-trufada': ['Sin Hongos Portobello', 'Sin Mayonesa de Trufa', 'Sin Tocineta', 'Sin Queso Paipa'],
  'salchipapa-valluna': ['Sin Emulsión de Lulo', 'Sin Aborrajado', 'Sin Monedas de Plátano'],
  'salchipapa-santandereana': ['Sin Cebolla Encurtida', 'Sin Tártara Brava', 'Sin Bastones de Yuca', 'Sin Queso Paipa'],
  'salchipapa-pastusa': ['Sin Ají de Maní', 'Sin Mote', 'Sin Queso Campesino'],
  'salchipapa-cartagenera': ['Sin Cebolla Encurtida', 'Sin Suero Costeño', 'Sin Patacón Crocante', 'Sin Queso Costeño'],
  'salchipapa-pollo-bbq': ['Sin Salsa BBQ Panela', 'Sin Salsa Cuatro Quesos', 'Sin Cebollino'],
  'salchipapa-bogotana-mixta': ['Sin Salsa Tártara', 'Sin Piña Calada', 'Sin Queso Mozzarella'],

  // ---- PIZZAS CARNÍVORAS (10 — 0 cebolla, 0 piña, 0 vegetales prohibidos) ----
  'pizza-pepperoni-doble': ['Sin Salsa Rosada', 'Sin Mantequilla de Ajo', 'Sin Queso Parmesano', 'Sin Orégano'],
  'pizza-tres-carnes-colombiana': ['Sin Salsa Rosada', 'Sin Tocineta', 'Sin Chorizo', 'Sin Queso Doble Crema'],
  'pizza-chicharron-bbq': ['Sin Salsa BBQ Panela', 'Sin Emulsión de Ajo', 'Sin Tocineta', 'Sin Queso Costeño'],
  'pizza-pollo-tocineta-blanca': ['Sin Mantequilla de Ajo', 'Sin Tocineta', 'Sin Salsa Cuatro Quesos'],
  'pizza-carne-desmechada-rosada': ['Sin Salsa Rosada', 'Sin Queso Doble Crema'],
  'pizza-salami-jamon-provolone': ['Sin Salsa Rosada', 'Sin Tocineta', 'Sin Salami', 'Sin Orégano'],
  'pizza-llanera-al-barril': ['Sin Salsa Rosada', 'Sin Queso Siete Cueros'],
  'pizza-chorizo-butifarra': ['Sin Salsa Rosada', 'Sin Mantequilla de Ajo', 'Sin Butifarra', 'Sin Queso Costeño'],
  'pizza-pulled-pork-cheddar': ['Sin Salsa Rosada', 'Sin Salsa BBQ Panela', 'Sin Tocineta', 'Sin Queso Cheddar'],
  'pizza-borde-queso-suprema': ['Sin Salsa Rosada', 'Sin Mantequilla de Ajo', 'Sin Tocineta', 'Sin Chorizo'],

  // ---- ACOMPAÑAMIENTOS & ENTRADAS (4) ----
  'papas-rusticas': ['Sin Páprika', 'Sin Sal', 'Sin Ajo en Polvo', 'Sin Salsa Tártara'],
  'empanaditas-criollas': ['Sin Ají', 'Sin Limón'],
  'yucas-crocantes': ['Sin Suero Costeño', 'Sin Sal'],
  'arepitas-choclo': ['Sin Queso Campesino', 'Sin Mantequilla'],

  // ---- BEBIDAS ARTESANALES (5) ----
  'limonada-coco': ['Sin Cardamomo', 'Sin Coco Rallado', 'Sin Azúcar Extra', 'Poco Hielo'],
  'limonada-panela': ['Sin Hielo', 'Poco Hielo', 'Sin Maracuyá Extra'],
  'soda-lulo': ['Sin Hierbabuena', 'Sin Hielo', 'Poco Hielo', 'Sin Jarabe'],
  'malta-leche-condensada': ['Sin Hielo', 'Poca Leche Condensada'],
  'gaseosa-postobon': ['Sin Hielo', 'Sin Limón'],

  // ---- POSTRES RÁPIDOS (2) ----
  'oblea-septima': ['Sin Queso Costeño', 'Sin Dulce de Moras', 'Poco Arequipe'],
  'churros-criollos': ['Sin Canela', 'Sin Dip de Café'],
};

/**
 * Returns curated ingredient exclusions for a specific product ID,
 * falling back to category defaults if a newly added product has no specific entry.
 */
export function getExclusionsForProduct(productId: string, categoryId?: string): string[] {
  const specific = EXCLUSIONS_BY_PRODUCT_ID[productId];
  if (specific) {
    return specific;
  }
  if (categoryId && EXCLUSIONS_BY_CATEGORY[categoryId]) {
    return EXCLUSIONS_BY_CATEGORY[categoryId];
  }
  return EXCLUSIONS_BY_CATEGORY['default'];
}
