import type { OrderItemDetail, OrderSummary } from '../../types/domain.ts';
import { getRecipeByProductId } from '../recipes/index.ts';

export type KitchenStation = 'all' | 'plancha' | 'freidora' | 'horno' | 'barra';
export type ConcreteKitchenStation = Exclude<KitchenStation, 'all'>;

export interface KitchenStationMeta {
  id: KitchenStation;
  label: string;
  shortLabel: string;
  icon: string;
  categories: string[];
}

export const CATEGORY_TO_STATION: Record<string, ConcreteKitchenStation> = {
  burgers: 'plancha',
  dogs: 'plancha',
  salchipapas: 'freidora',
  sides: 'freidora',
  pizzas: 'horno',
  drinks: 'barra',
  desserts: 'barra',
};

export const KITCHEN_STATIONS: KitchenStationMeta[] = [
  { id: 'all', label: 'Todas', shortLabel: 'Todas', icon: '🍽️', categories: [] },
  { id: 'plancha', label: 'Plancha', shortLabel: 'Plancha', icon: '🔥', categories: ['burgers', 'dogs'] },
  { id: 'freidora', label: 'Freidora', shortLabel: 'Freidora', icon: '🍟', categories: ['salchipapas', 'sides'] },
  { id: 'horno', label: 'Horno Pizza', shortLabel: 'Horno', icon: '🍕', categories: ['pizzas'] },
  { id: 'barra', label: 'Barra', shortLabel: 'Barra', icon: '🥤', categories: ['drinks', 'desserts'] },
];

const STATION_META_BY_ID = new Map<KitchenStation, KitchenStationMeta>(
  KITCHEN_STATIONS.map((s) => [s.id, s])
);

const CONCRETE_STATION_ORDER: ConcreteKitchenStation[] = ['plancha', 'freidora', 'horno', 'barra'];

export function getStationMeta(station: KitchenStation): KitchenStationMeta {
  return STATION_META_BY_ID.get(station) ?? KITCHEN_STATIONS[0];
}

export function getStationForCategory(categoryId?: string | null): ConcreteKitchenStation | null {
  if (!categoryId) return null;
  return CATEGORY_TO_STATION[categoryId] ?? null;
}

export function resolveItemCategoryId(
  item: Pick<OrderItemDetail, 'product_id' | 'category_id'>
): string | null {
  if (item.category_id) return item.category_id;
  return getRecipeByProductId(item.product_id)?.categoryId ?? null;
}

export function getStationForOrderItem(
  item: Pick<OrderItemDetail, 'product_id' | 'category_id'>
): ConcreteKitchenStation | null {
  return getStationForCategory(resolveItemCategoryId(item));
}

export function doesItemMatchStation(
  item: Pick<OrderItemDetail, 'product_id' | 'category_id'>,
  station: KitchenStation
): boolean {
  if (station === 'all') return true;
  return getStationForOrderItem(item) === station;
}

export function orderHasItemsForStation(
  order: Pick<OrderSummary, 'items'>,
  station: KitchenStation
): boolean {
  if (station === 'all') return true;
  return order.items.some((item) => doesItemMatchStation(item, station));
}

export function filterOrdersByStation(
  orders: OrderSummary[],
  station: KitchenStation
): OrderSummary[] {
  if (station === 'all') return orders;
  return orders.filter((order) => orderHasItemsForStation(order, station));
}

export function getOrderStations(
  order: Pick<OrderSummary, 'items'>
): ConcreteKitchenStation[] {
  const found = new Set<ConcreteKitchenStation>();
  for (const item of order.items) {
    const station = getStationForOrderItem(item);
    if (station) found.add(station);
  }
  return CONCRETE_STATION_ORDER.filter((s) => found.has(s));
}

export function countOrdersByStation(orders: OrderSummary[]): Record<KitchenStation, number> {
  const counts: Record<KitchenStation, number> = {
    all: orders.length,
    plancha: 0,
    freidora: 0,
    horno: 0,
    barra: 0,
  };

  for (const order of orders) {
    const stations = getOrderStations(order);
    for (const s of stations) {
      counts[s] += 1;
    }
  }

  return counts;
}
