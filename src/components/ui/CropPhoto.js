import React, { useState } from 'react';
import { Image, View, StyleSheet } from 'react-native';
import CROP_IMAGES from '../../data/cropImages';
import { PlanColors as C, Radius } from '../../theme';
import BotanicalIcon from './BotanicalIcon';

export default function CropPhoto({ cropId, size = 44, wide = false }) {
    const [failed, setFailed] = useState(null);
    const source = CROP_IMAGES[cropId];
    return (
        <View style={[styles.well, wide ? styles.landscape : { width: size, height: size }]}>
            {source && failed !== cropId
                ? <Image accessible={false} source={source} resizeMode="contain" style={styles.photo}
                    onError={() => setFailed(cropId)} />
                : <BotanicalIcon name="image" color={C.textMuted} />}
        </View>
    );
}

const styles = StyleSheet.create({
    well: {
        backgroundColor: C.photoWell, borderColor: C.borderDecorative, borderWidth: 1,
        borderRadius: Radius.control, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    },
    photo: { width: '100%', height: '100%' },
    landscape: { width: '100%', aspectRatio: 4 / 3 },
});
