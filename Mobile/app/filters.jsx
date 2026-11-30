import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Icon from 'react-native-vector-icons/Feather';
import { useTranslation } from 'react-i18next';
import { useFilters } from '../context/FilterContext';
import { CATEGORIES, CONDITIONS } from '../constants/Categories';
import { conditionLabel } from '../utils/conditionLabel';

export default function FilterScreen() {
  // Real status-bar / notch inset (Android full screen); iOS shows this as a sheet (inset 0) → min 12.
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useTranslation();
  const { filters, updateFilters, resetFilters } = useFilters();
  
  const [localFilters, setLocalFilters] = useState(filters);
  const [useLocation, setUseLocation] = useState(false);

  const handleApplyFilters = () => {
    updateFilters(localFilters);
    router.back();
  };

  const handleResetFilters = () => {
    resetFilters();
    setLocalFilters({
      searchQuery: '',
      category: '',
      minPrice: null,
      maxPrice: null,
      condition: '',
      city: '',
      postalCode: '',
      latitude: null,
      longitude: null,
      radius: 0,
    });
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Icon name="x" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('filters.title')}</Text>
        <TouchableOpacity onPress={handleResetFilters}>
          <Text style={styles.resetText}>{t('filters.reset')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content}>
        {/* Category Filter */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('filters.category')}</Text>
          <View style={styles.categoryGrid}>
            {CATEGORIES.map((cat) => {
              const active = (localFilters.category || '') === cat.name;
              return (
              <TouchableOpacity
                key={cat.labelKey}
                style={[
                  styles.categoryChip,
                  active && styles.categoryChipActive
                ]}
                onPress={() => setLocalFilters({ ...localFilters, category: cat.name })}
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    active && styles.categoryChipTextActive
                  ]}
                >
                  {t(cat.labelKey)}
                </Text>
              </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Price Range */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('filters.priceRange')}</Text>
          <View style={styles.priceInputs}>
            <View style={styles.priceInputContainer}>
              <Text style={styles.priceLabel}>{t('filters.minPrice')}</Text>
              <TextInput
                style={styles.priceInput}
                placeholder="0"
                keyboardType="number-pad"
                value={localFilters.minPrice?.toString() || ''}
                onChangeText={(text) => setLocalFilters({ 
                  ...localFilters, 
                  minPrice: text.replace(/[^0-9]/g, '') ? Number(text.replace(/[^0-9]/g, '')) : null
                })}
              />
            </View>
            <Text style={styles.priceSeparator}>-</Text>
            <View style={styles.priceInputContainer}>
              <Text style={styles.priceLabel}>{t('filters.maxPrice')}</Text>
              <TextInput
                style={styles.priceInput}
                placeholder="10000"
                keyboardType="number-pad"
                value={localFilters.maxPrice?.toString() || ''}
                onChangeText={(text) => setLocalFilters({ 
                  ...localFilters, 
                  maxPrice: text.replace(/[^0-9]/g, '') ? Number(text.replace(/[^0-9]/g, '')) : null
                })}
              />
            </View>
          </View>
        </View>

        {/* Condition Filter */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('filters.condition')}</Text>
          <View style={styles.conditionButtons}>
            {CONDITIONS.map((cond) => (
              <TouchableOpacity
                key={cond}
                style={[
                  styles.conditionButton,
                  localFilters.condition === cond && styles.conditionButtonActive
                ]}
                onPress={() => setLocalFilters({ 
                  ...localFilters, 
                  condition: localFilters.condition === cond ? '' : cond 
                })}
              >
                <Text
                  style={[
                    styles.conditionButtonText,
                    localFilters.condition === cond && styles.conditionButtonTextActive
                  ]}
                >
                  {conditionLabel(cond)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Location Filter */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('filters.location')}</Text>
          
          <View style={styles.switchContainer}>
            <Text style={styles.switchLabel}>{t('filters.useMyLocation')}</Text>
            <Switch
              value={useLocation}
              onValueChange={setUseLocation}
              trackColor={{ false: '#D1D5DB', true: '#008235' }}
              thumbColor={useLocation ? '#FFFFFF' : '#F3F4F6'}
            />
          </View>

          {!useLocation && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('filters.city')}
                value={localFilters.city}
                onChangeText={(text) => setLocalFilters({ ...localFilters, city: text })}
              />
              <TextInput
                style={styles.input}
                placeholder={t('filters.postalCode')}
                value={localFilters.postalCode}
                onChangeText={(text) => setLocalFilters({ ...localFilters, postalCode: text })}
              />
            </>
          )}

          {useLocation && (
            <View style={styles.radiusContainer}>
              <Text style={styles.radiusLabel}>
                {t('filters.searchRadius', { km: localFilters.radius })}
              </Text>
              <View style={styles.sliderContainer}>
                <Text style={styles.sliderValue}>0 km</Text>
                <View style={styles.sliderTrack}>
                  <View style={[styles.sliderFill, { width: `${localFilters.radius}%` }]} />
                </View>
                <Text style={styles.sliderValue}>100 km</Text>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.applyButton} onPress={handleApplyFilters}>
          <Text style={styles.applyButtonText}>{t('filters.apply')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    backgroundColor: '#008235',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  resetText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 12,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  categoryChipActive: {
    backgroundColor: '#DCFCE7',
    borderColor: '#008235',
  },
  categoryChipText: {
    fontSize: 14,
    color: '#6B7280',
  },
  categoryChipTextActive: {
    color: '#16A34A',
    fontWeight: '600',
  },
  priceInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  priceInputContainer: {
    flex: 1,
  },
  priceLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 4,
  },
  priceInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1F2937',
    backgroundColor: '#FFFFFF',
  },
  priceSeparator: {
    fontSize: 18,
    color: '#6B7280',
    marginTop: 20,
  },
  conditionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  conditionButton: {
    // Two per row: translated labels (e.g. "Qüsurlu / Təmirə ehtiyacı var") don't fit four across.
    flexBasis: '48%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  conditionButtonActive: {
    backgroundColor: '#DCFCE7',
    borderColor: '#008235',
  },
  conditionButtonText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
  conditionButtonTextActive: {
    color: '#16A34A',
    fontWeight: '600',
  },
  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  switchLabel: {
    fontSize: 14,
    color: '#1F2937',
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1F2937',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },
  radiusContainer: {
    marginTop: 12,
  },
  radiusLabel: {
    fontSize: 14,
    color: '#1F2937',
    marginBottom: 8,
  },
  sliderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sliderValue: {
    fontSize: 12,
    color: '#6B7280',
  },
  sliderTrack: {
    flex: 1,
    height: 4,
    backgroundColor: '#D1D5DB',
    borderRadius: 2,
  },
  sliderFill: {
    height: '100%',
    backgroundColor: '#008235',
    borderRadius: 2,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  applyButton: {
    backgroundColor: '#008235',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  applyButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
});