import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import type { MillSackProduct } from '../textures/millSackPrint';

/** The printed sack each of the mill's recipes is packed in. */
const RECIPE_SACK: Readonly<Record<string, MillSackProduct>> = {
  strong_white: 'strong',
  community_flour: 'community',
  fine_semolina: 'cornmeal',
};

export const sackForRecipe = (recipeId: string | null | undefined): MillSackProduct =>
  (recipeId && Object.prototype.hasOwnProperty.call(RECIPE_SACK, recipeId)
    ? RECIPE_SACK[recipeId]
    : undefined) ?? 'strong';

type Campaign = ReturnType<typeof useOperationsCampaignStore.getState>;

/** What the packers are filling: the order the line is producing for. */
export const lineSackProduct = (state: Campaign): MillSackProduct => {
  const id = state.execution.lineOrderId ?? state.activeOrderId;
  return sackForRecipe(state.orders.find((order) => order.id === id)?.recipe.id);
};

/** What is going out of the dock: the order the trucks are loading for. */
export const dispatchSackProduct = (state: Campaign): MillSackProduct =>
  sackForRecipe(state.execution.recipeId);

export const useLineSackProduct = () => useOperationsCampaignStore(lineSackProduct);
export const useDispatchSackProduct = () => useOperationsCampaignStore(dispatchSackProduct);
