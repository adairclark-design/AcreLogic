import React, { useState } from 'react';
import { Animated, Image, Pressable, View, StyleSheet } from 'react-native';
import CROP_IMAGES from '../../data/cropImages';
import { PlanColors as C, Radius, DURATION, useMotionValue } from '../../theme';
import BotanicalIcon from './BotanicalIcon';
import { fieldPhotoKey } from '../../utils/fieldPhotos';
import { FieldPhoto, photos } from './FieldPhoto';

export default function CropPhoto({ cropId, size = 44, wide = false, banner = false, height = 148 }) {
    const [failed, setFailed] = useState(null);
    const [fieldError, setFieldError] = useState(null);
    const field = fieldError !== cropId && photos[fieldPhotoKey(cropId)];
    const source = CROP_IMAGES[cropId];
    return <View style={[styles.frame, wide ? (banner ? [styles.banner, { height }] : styles.landscape) : { width: size, height: size }]}>
        {banner && !field && <FieldPhoto source={photos.rows} style={{ opacity: 0.35 }} />}
        {field ? <FieldPhoto source={field} onError={() => setFieldError(cropId)} />
            : source && failed !== cropId ? <View style={[styles.well, wide && styles.portrait]}>
                <Image accessible={false} source={source} resizeMode="contain" style={styles.photo}
                    onError={() => setFailed(cropId)} />
            </View> : <BotanicalIcon name="image" color={C.textMuted} />}
    </View>;
}

export function ScoutPhoto({ cropId, name }) {
    const [zoom, setZoom] = useState(false);
    const scale = useMotionValue(zoom ? 1.8 : 1, DURATION.scout, 1);
    return <Pressable accessibilityRole="button" accessibilityLabel={(zoom ? 'Zoom out ' : 'Magnify ') + name}
        onPress={() => setZoom(!zoom)} style={styles.scout}>
        <Animated.View style={{ transform: [{ scale }] }}>
            <CropPhoto cropId={cropId} wide banner />
        </Animated.View>
        <View style={styles.tool}><BotanicalIcon name={zoom ? 'zoom-out' : 'zoom-in'} size={17} /></View>
    </Pressable>;
}

const styles = StyleSheet.create({
    frame: { backgroundColor: C.inset, borderRadius: Radius.control, overflow: 'hidden',
        alignItems: 'center', justifyContent: 'center' },
    well: { backgroundColor: C.photoWell, borderColor: C.borderDecorative, borderWidth: 1,
        width: '100%', height: '100%', overflow: 'hidden', borderRadius: Radius.control },
    portrait: { width: 'auto', height: '82%', aspectRatio: 1, borderRadius: Radius.full },
    photo: { width: '100%', height: '100%' },
    landscape: { width: '100%', aspectRatio: 4 / 3 },
    banner: { width: '100%' },
    scout: { overflow: 'hidden', borderRadius: Radius.control },
    tool: { position: 'absolute', right: 8, bottom: 8, padding: 9, borderRadius: Radius.full, backgroundColor: C.canvas },
});
