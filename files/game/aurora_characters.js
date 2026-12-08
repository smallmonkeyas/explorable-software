export const PLAYER_APPEARANCE = Object.freeze({
  characterId: 'player',
  outfitId: 'visiting_researcher',
  outfitLabel: '到访研究者',
  assetId: 'player-traveler-v1-original-fictional-adult',
  url: new URL('../assets/aurora/player-traveler.webp', import.meta.url).href
});

export const LINLAN_WARDROBE_PLAN = Object.freeze([
  'new_chinese_life',
  'research_work',
  'professional_secretary',
  'adult_collegiate_casual',
  'black_evening_dress',
  'white_ceremony_and_event'
]);

export const LINLAN_OUTFITS = Object.freeze({
  new_chinese_life: Object.freeze({
    id: 'new_chinese_life',
    label: '新中式生活装',
    assetId: 'linlan-life-v1-original-fictional-adult',
    url: new URL('../assets/aurora/linlan-life.webp', import.meta.url).href
  }),
  research_work: Object.freeze({
    id: 'research_work',
    label: '科研工作装',
    assetId: 'linlan-research-v1-original-fictional-adult',
    url: new URL('../assets/aurora/linlan-research.webp', import.meta.url).href
  })
});

// Appearance consumes the autonomous activity; it never owns or changes the
// activity state. New wardrobe assets can be added without touching the model.
const ACTIVITY_OUTFITS = Object.freeze({
  reading: 'new_chinese_life',
  tending: 'new_chinese_life',
  walking: 'research_work',
  tea: 'new_chinese_life'
});

export function resolveLinlanAppearance(activityId) {
  const outfitId = ACTIVITY_OUTFITS[activityId] || 'new_chinese_life';
  const outfit = LINLAN_OUTFITS[outfitId];
  return {
    characterId: 'linlan',
    outfitId,
    outfitLabel: outfit.label,
    assetId: outfit.assetId,
    url: outfit.url,
    expressionAsset: 'gentle_default'
  };
}
