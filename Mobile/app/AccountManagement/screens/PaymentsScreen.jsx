import React from "react"
import { t } from 'i18next';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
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
 * PaymentsScreen Component
 *
 * Displays payment and billing information with informational cards.
 * Payment methods and billing address updates require admin access.
 *
 * @param {Object} props - Component props
 * @param {Function} props.goBack - Function to navigate back to menu
 * @returns {JSX.Element} Payments screen component
 */
export const PaymentsScreen = ({ goBack }) => (
  <View style={styles.screen}>
    {renderHeader(t('account.menu.payments'), t('account.payments.subtitle'), true, goBack)}

    <ScrollView style={styles.content} contentContainerStyle={styles.contentPadding}>
      <AnimatedCard>
        <Text style={styles.sectionLabel}>{t('account.payments.methods')}</Text>
        <SettingCard
          icon="credit-card"
          label={t('account.payments.payout')}
          value={t('account.contactAdmin')}
          iconColor="#3B82F6"
          iconBg="#EFF6FF"
          isStatic={true}
        />
      </AnimatedCard>

      <AnimatedCard delay={100}>
        <Text style={styles.sectionLabel}>{t('account.payments.billingSection')}</Text>
        <SettingCard
          icon="map-pin"
          label={t('account.billing.title')}
          value={t('account.contactAdmin')}
          iconColor="#F59E0B"
          iconBg="#FFFBEB"
          isStatic={true}
        />
      </AnimatedCard>

      <AnimatedCard delay={200}>
        <View style={styles.paymentInfoCard}>
          <Feather name="info" size={20} color="#3B82F6" />
          <View style={{ flex: 1 }}>
            <Text style={styles.paymentInfoTitle}>{t('account.payments.adminTitle')}</Text>
            <Text style={styles.paymentInfoDesc}>
              {t('account.payments.adminText')}
            </Text>
          </View>
        </View>
      </AnimatedCard>
    </ScrollView>
  </View>
)
