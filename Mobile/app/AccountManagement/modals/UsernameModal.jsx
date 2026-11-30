/**
 * UsernameModal Component
 *
 * Modal dialog for updating the user's username.
 * Provides a simple input field for entering a new username with validation.
 *
 * @component
 * @param {Object} props - Component props
 * @param {boolean} props.visible - Controls modal visibility
 * @param {Function} props.onClose - Callback when modal is closed
 * @param {string} props.tempUsername - Temporary username value
 * @param {Function} props.setTempUsername - Function to update temporary username
 * @param {Function} props.onSave - Callback when save button is clicked
 * @param {boolean} props.loading - Loading state for save operation
 */

import React from "react";
import { t } from 'i18next';
import {
  Modal,
  KeyboardAvoidingView,
  Platform,
  View,
  Text,
  TouchableOpacity,
  Pressable,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { AnimatedButton, AnimatedInput } from "../../../Components/ui";
import { styles } from "../Accountsetting";

export const UsernameModal = ({
  visible,
  onClose,
  tempUsername,
  setTempUsername,
  onSave,
  loading,
}) => {
  /**
   * Handles modal close and resets the temporary username
   */
  const handleClose = () => {
    onClose();
    setTempUsername("");
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <Pressable style={styles.backdrop} onPress={handleClose}>
          <View style={styles.modalContainer}>
            <Pressable onPress={(e) => e.stopPropagation()}>
              <View style={styles.modal}>
                {/* Modal Header */}
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>{t('account.username.title')}</Text>
                  <TouchableOpacity
                    onPress={handleClose}
                    style={styles.modalCloseButton}
                    activeOpacity={0.7}
                  >
                    <Feather name="x" size={20} color="#6B7280" />
                  </TouchableOpacity>
                </View>

                {/* Modal Content */}
                <View style={styles.modalContent}>
                  <AnimatedInput
                    label={t('auth.usernameLabel')}
                    value={tempUsername}
                    onChangeText={(val) => setTempUsername(val)}
                    icon="user"
                    placeholder={t('account.username.placeholder')}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>

                {/* Modal Footer */}
                <View style={styles.modalFooter}>
                  <AnimatedButton
                    title={t('common.cancel')}
                    onPress={handleClose}
                    variant="secondary"
                    style={styles.modalButton}
                  />
                  <AnimatedButton
                    title={t('common.save')}
                    onPress={onSave}
                    loading={loading}
                    style={styles.modalButton}
                  />
                </View>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};
