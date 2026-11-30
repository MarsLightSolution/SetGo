import React from "react"
import { t } from 'i18next';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native"
import Feather from "@expo/vector-icons/Feather"
import { AnimatedCard, SettingCard } from "../../../Components/ui"
import { styles } from "../Accountsetting"

/**
 * Renders the header section with title, subtitle, and optional back button
 *
 * @param {string} title - Header title
 * @param {string} subtitle - Header subtitle
 * @param {boolean} showBack - Whether to show back button
 * @param {Function} goBack - Function to call when back button is pressed
 * @returns {JSX.Element} Header component
 */
const renderHeader = (title, subtitle, showBack, goBack) => (
  <View style={styles.header}>
    <View style={styles.headerContent}>
      {showBack && (
        <TouchableOpacity onPress={goBack} style={styles.backButton} activeOpacity={0.7}>
          <Feather name="arrow-left" size={24} color="#fff" />
        </TouchableOpacity>
      )}
      <View style={styles.headerTextContainer}>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle && <Text style={styles.headerSubtitle}>{subtitle}</Text>}
      </View>
    </View>
  </View>
)

/**
 * PrivacyScreen Component
 *
 * Displays privacy and data protection settings with informational cards
 * about privacy policy, data protection, and security measures.
 *
 * @param {Object} props - Component props
 * @param {Function} props.goBack - Function to navigate back to menu
 * @returns {JSX.Element} Privacy screen component
 */
export const PrivacyScreen = ({ goBack }) => (
  <View style={styles.screen}>
    {renderHeader(t('account.menu.privacy'), t('account.privacy.subtitle'), true, goBack)}

    <ScrollView style={styles.content} contentContainerStyle={styles.contentPadding}>
      <AnimatedCard>
        <Text style={styles.sectionLabel}>{t('account.privacy.section')}</Text>
        <View style={styles.cardGroup}>
          {[
            { icon: "settings", label: t('account.privacy.settings'), desc: t('account.privacy.settingsDesc') },
            { icon: "file-text", label: t('auth.privacyLink'), desc: t('account.privacy.policyDesc') },
            { icon: "shield", label: t('account.privacy.protection'), desc: t('account.privacy.protectionDesc') },
          ].map((item, index) => (
            <SettingCard
              key={index}
              icon={item.icon}
              label={item.label}
              value={item.desc}
              iconColor="#008235"
              iconBg="#DCFCE7"
              onPress={() => Alert.alert(item.label, t('account.privacy.comingSoon'))}
            />
          ))}
        </View>
      </AnimatedCard>

      <AnimatedCard delay={100}>
        <View style={styles.privacyCard}>
          <Feather name="lock" size={24} color="#008235" />
          <Text style={styles.privacyTitle}>{t('account.privacy.safeTitle')}</Text>
          <Text style={styles.privacyDesc}>
            {t('account.privacy.safeText')}
          </Text>
        </View>
      </AnimatedCard>
    </ScrollView>
  </View>
)
