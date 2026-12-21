// Never infer photographic suitability from the extension or the crop category.
export function fieldPhotoKey(cropId) {
    if (/^tomato_(roma|san_marzano|amish_paste|early_girl|celebrity|better_boy|big_boy|beefmaster|brandywine|mortgage_lifter|heirloom_beefsteak)$/.test(cropId)) return 'tomato';
    if (/^carrot_(nantes|chantenay|danvers|imperator|bolero|nelson|napoli|yaya)$/.test(cropId)) return 'carrot';
    if (/^zucchini/.test(cropId) && !/gold|yellow/.test(cropId)) return 'squash';
    if (/^beet_(chioggia|detroit|early|red)/.test(cropId)) return 'beet';
    if (/^(bean_haricot_vert|bean_pole_kentucky|bush_bean_(blue|provider|jade|contender|strike)|pole_bean_blue)/.test(cropId)) return 'beans';
    if (/^lettuce_(butter|green|bibb|boston|salad_bowl_green|mix|romaine_parris)/.test(cropId)) return 'lettuce';
    return null;
}
