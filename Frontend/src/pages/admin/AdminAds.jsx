import React, { useState, useEffect, useRef } from "react";
import { t } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Button,
  TextField,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  Switch,
  FormControlLabel,
  CircularProgress,
  Card,
  CardContent,
  Tooltip,
} from "@mui/material";
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Close as CloseIcon,
  CloudUpload as UploadIcon,
  Visibility as ViewIcon,
  TrendingUp as StatsIcon,
  Image as ImageIcon,
} from "@mui/icons-material";
import {
  showSuccessToast,
  showErrorToast,
  ToastifyContainer,
} from "../../Hooks/Tostify";

const AdminAds = () => {
  useTranslation(); // redraw in the new language when it changes
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAd, setEditingAd] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const fileInputRef = useRef(null);
  const [imagePreview, setImagePreview] = useState(null);

  const [formData, setFormData] = useState({
    title: "",
    position: "left",
    link: "",
    linkTarget: "_blank",
    isActive: true,
    priority: 0,
    startDate: "",
    endDate: "",
    image: null,
  });

  const positions = [
    { value: "left", label: t('admin.ads.pos.left') },
    { value: "right", label: t('admin.ads.pos.right') },
    { value: "banner", label: t('admin.ads.pos.top') },
    { value: "inline", label: t('admin.ads.pos.inline') },
  ];

  const fetchAds = async () => {
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SERVER}/api/ads/admin/all`,
        { credentials: "include" }
      );
      const data = await res.json();
      if (data.success) setAds(data.ads);
    } catch (error) {
      console.error("Fetch ads error:", error);
      showErrorToast(t('admin.ads.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SERVER}/api/ads/admin/stats`,
        { credentials: "include" }
      );
      const data = await res.json();
      if (data.success) setStats(data);
    } catch (error) {
      console.error("Fetch stats error:", error);
    }
  };

  useEffect(() => {
    fetchAds();
    fetchStats();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showErrorToast(t('admin.ads.imageTooBig'));
        return;
      }
      setFormData((prev) => ({ ...prev, image: file }));
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const openCreateDialog = () => {
    setEditingAd(null);
    setFormData({
      title: "",
      position: "left",
      link: "",
      linkTarget: "_blank",
      isActive: true,
      priority: 0,
      startDate: "",
      endDate: "",
      image: null,
    });
    setImagePreview(null);
    setDialogOpen(true);
  };

  const openEditDialog = (ad) => {
    setEditingAd(ad);
    setFormData({
      title: ad.title,
      position: ad.position,
      link: ad.link || "",
      linkTarget: ad.linkTarget || "_blank",
      isActive: ad.isActive,
      priority: ad.priority || 0,
      startDate: ad.startDate ? ad.startDate.split("T")[0] : "",
      endDate: ad.endDate ? ad.endDate.split("T")[0] : "",
      image: null,
    });
    setImagePreview(ad.image);
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!formData.title) return showErrorToast(t('form.titleRequired'));
    if (!editingAd && !formData.image)
      return showErrorToast(t('admin.ads.imageRequired'));

    setSaving(true);

    try {
      const formDataToSend = new FormData();
      Object.entries(formData).forEach(([key, value]) => {
        if (value !== null && value !== "") {
          formDataToSend.append(key, value);
        }
      });

      const url = editingAd
        ? `${import.meta.env.VITE_SERVER}/api/ads/admin/${editingAd._id}`
        : `${import.meta.env.VITE_SERVER}/api/ads/admin/create`;

      const res = await fetch(url, {
        method: editingAd ? "PUT" : "POST",
        body: formDataToSend,
        credentials: "include",
      });

      const data = await res.json();

      if (data.success) {
        showSuccessToast(
          editingAd ? t('admin.ads.updated') : t('admin.ads.created')
        );
        setDialogOpen(false);
        fetchAds();
        fetchStats();
      } else {
        showErrorToast(data.message || t('admin.operationFailed'));
      }
    } catch (error) {
      console.error("Submit error:", error);
      showErrorToast(t('form.somethingWentWrong'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (adId) => {
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SERVER}/api/ads/admin/${adId}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      );

      const data = await res.json();

      if (data.success) {
        showSuccessToast(t('admin.ads.deleted'));
        setDeleteConfirm(null);
        fetchAds();
        fetchStats();
      } else {
        showErrorToast(data.message || t('admin.deleteFailed'));
      }
    } catch (error) {
      console.error("Delete error:", error);
      showErrorToast(t('form.somethingWentWrong'));
    }
  };

  const toggleAdStatus = async (ad) => {
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SERVER}/api/ads/admin/${ad._id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !ad.isActive }),
          credentials: "include",
        }
      );

      const data = await res.json();

      if (data.success) {
        showSuccessToast(`Ad ${!ad.isActive ? "activated" : "deactivated"}`);
        fetchAds();
      }
    } catch (error) {
      console.error("Toggle error:", error);
      showErrorToast(t('admin.statusFailed'));
    }
  };

  const calculateCTR = (clicks, impressions) => {
    if (!impressions) return "0.00%";
    return ((clicks / impressions) * 100).toFixed(2) + "%";
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <CircularProgress color="success" />
      </div>
    );
  }

  return (
    <>
      <ToastifyContainer />
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-800">{t('admin.ads.pageTitle')}</h1>
              <p className="text-gray-500">
                {t('admin.ads.pageSubtitle')}
              </p>
            </div>
            <Button
              variant="contained"
              color="success"
              startIcon={<AddIcon />}
              onClick={openCreateDialog}
            >
              {t('admin.ads.createNew')}
            </Button>
          </div>

          {/* Stats Cards */}
          {stats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <Card>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-500">{t('admin.ads.total')}</p>
                      <p className="text-2xl font-bold">
                        {stats.overall?.totalAds || 0}
                      </p>
                    </div>
                    <ImageIcon
                      className="text-gray-400"
                      style={{ fontSize: 40 }}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-500">{t('admin.ads.activeCount')}</p>
                      <p className="text-2xl font-bold text-green-600">
                        {stats.overall?.activeAds || 0}
                      </p>
                    </div>
                    <ViewIcon
                      className="text-green-400"
                      style={{ fontSize: 40 }}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-500">
                        {t('admin.ads.totalImpressions')}
                      </p>
                      <p className="text-2xl font-bold text-blue-600">
                        {stats.overall?.totalImpressions?.toLocaleString() || 0}
                      </p>
                    </div>
                    <StatsIcon
                      className="text-blue-400"
                      style={{ fontSize: 40 }}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-500">{t('admin.ads.totalClicks')}</p>
                      <p className="text-2xl font-bold text-purple-600">
                        {stats.overall?.totalClicks?.toLocaleString() || 0}
                      </p>
                    </div>
                    <div className="text-purple-400 text-sm font-medium">
                      CTR:{" "}
                      {calculateCTR(
                        stats.overall?.totalClicks,
                        stats.overall?.totalImpressions
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* ADS TABLE */}
          <TableContainer component={Paper} className="shadow-md">
            <Table>
              <TableHead>
                <TableRow className="bg-gray-100">
                  <TableCell>{t('admin.preview')}</TableCell>
                  <TableCell>{t('form.title')}</TableCell>
                  <TableCell>{t('admin.ads.position')}</TableCell>
                  <TableCell>{t('transactionHistory.tableHeader.status')}</TableCell>
                  <TableCell>{t('admin.ads.impressions')}</TableCell>
                  <TableCell>{t('admin.ads.clicks')}</TableCell>
                  <TableCell>CTR</TableCell>
                  <TableCell>{t('mySearch.tableHeaderActions')}</TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {ads.length > 0 ? (
                  ads.map((ad) => (
                    <TableRow key={ad._id} hover>
                      <TableCell>
                        <img
                          src={ad.image}
                          alt={ad.title}
                          className="w-16 h-20 object-cover rounded"
                        />
                      </TableCell>

                      <TableCell>
                        <div>
                          <p className="font-medium">{ad.title}</p>

                          {/* FIXED JSX */}
                          {ad.link && (
                            <a
                              href={ad.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-500 hover:underline"
                            >
                              {ad.link.substring(0, 30)}...
                            </a>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <Chip
                          label={
                            positions.find(
                              (p) => p.value === ad.position
                            )?.label || ad.position
                          }
                          size="small"
                          variant="outlined"
                        />
                      </TableCell>

                      <TableCell>
                        <Switch
                          checked={ad.isActive}
                          onChange={() => toggleAdStatus(ad)}
                          color="success"
                          size="small"
                        />
                      </TableCell>

                      <TableCell>
                        {ad.impressions?.toLocaleString() || 0}
                      </TableCell>

                      <TableCell>
                        {ad.clicks?.toLocaleString() || 0}
                      </TableCell>

                      <TableCell>
                        {calculateCTR(ad.clicks, ad.impressions)}
                      </TableCell>

                      <TableCell>
                        <div className="flex gap-1">
                          <Tooltip title={t('profileMgmt.editButton')}>
                            <IconButton
                              size="small"
                              onClick={() => openEditDialog(ad)}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title={t('mySearch.deleteButton')}>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setDeleteConfirm(ad)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} align="center" className="py-8">
                      <ImageIcon
                        style={{ fontSize: 48, color: "#ccc" }}
                      />
                      <p className="text-gray-500 mt-2">{t('admin.ads.noneFound')}</p>
                      <Button
                        variant="outlined"
                        color="success"
                        onClick={openCreateDialog}
                        className="mt-4"
                      >
                        {t('admin.ads.createFirst')}
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* CREATE / EDIT Dialog */}
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle className="flex justify-between items-center">
              <span>{editingAd ? t('userInfo.editAdTitle') : t('admin.ads.createNew')}</span>
              <IconButton onClick={() => setDialogOpen(false)} size="small">
                <CloseIcon />
              </IconButton>
            </DialogTitle>

            <DialogContent dividers>
              <div className="space-y-4">
                {/* IMAGE UPLOAD */}
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t('admin.ads.imageReq')}
                  </label>

                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-green-500 transition-colors"
                  >
                    {imagePreview ? (
                      <img
                        src={imagePreview}
                        alt={t('admin.preview')}
                        className="max-h-48 mx-auto rounded"
                      />
                    ) : (
                      <div className="py-8">
                        <UploadIcon
                          className="text-gray-400 mx-auto"
                          style={{ fontSize: 48 }}
                        />
                        <p className="text-gray-500 mt-2">
                          {t('admin.ads.clickUpload')}
                        </p>
                        <p className="text-xs text-gray-400">
                          {t('admin.ads.recommended')}
                        </p>
                      </div>
                    )}
                  </div>

                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </div>

                <TextField
                  label={t('admin.ads.titleReq')}
                  name="title"
                  value={formData.title}
                  onChange={handleChange}
                  fullWidth
                />

                <TextField
                  select
                  label={t('admin.ads.positionReq')}
                  name="position"
                  value={formData.position}
                  onChange={handleChange}
                  fullWidth
                >
                  {positions.map((pos) => (
                    <MenuItem key={pos.value} value={pos.value}>
                      {pos.label}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  label={t('admin.ads.link')}
                  name="link"
                  value={formData.link}
                  onChange={handleChange}
                  placeholder="https://example.com"
                  fullWidth
                />

                <TextField
                  select
                  label={t('admin.ads.linkTarget')}
                  name="linkTarget"
                  value={formData.linkTarget}
                  onChange={handleChange}
                  fullWidth
                >
                  <MenuItem value="_blank">{t('admin.ads.newTab')}</MenuItem>
                  <MenuItem value="_self">{t('admin.ads.sameTab')}</MenuItem>
                </TextField>

                <TextField
                  label={t('admin.ads.priority')}
                  name="priority"
                  type="number"
                  value={formData.priority}
                  onChange={handleChange}
                  helperText={t('admin.ads.priorityHint')}
                  fullWidth
                />

                <div className="grid grid-cols-2 gap-4">
                  <TextField
                    label={t('admin.ads.startDate')}
                    name="startDate"
                    type="date"
                    value={formData.startDate}
                    onChange={handleChange}
                    InputLabelProps={{ shrink: true }}
                    fullWidth
                  />

                  <TextField
                    label={t('admin.ads.endDate')}
                    name="endDate"
                    type="date"
                    value={formData.endDate}
                    onChange={handleChange}
                    InputLabelProps={{ shrink: true }}
                    fullWidth
                  />
                </div>

                <FormControlLabel
                  control={
                    <Switch
                      name="isActive"
                      checked={formData.isActive}
                      onChange={handleChange}
                      color="success"
                    />
                  }
                  label={t('admin.active')}
                />
              </div>
            </DialogContent>

            <DialogActions>
              <Button onClick={() => setDialogOpen(false)}>{t('navbar.cancel')}</Button>
              <Button
                variant="contained"
                color="success"
                onClick={handleSubmit}
                disabled={saving}
              >
                {saving ? (
                  <CircularProgress size={20} />
                ) : editingAd ? (
                  "Update"
                ) : (
                  "Create"
                )}
              </Button>
            </DialogActions>
          </Dialog>

          {/* DELETE CONFIRMATION */}
          <Dialog
            open={!!deleteConfirm}
            onClose={() => setDeleteConfirm(null)}
          >
            <DialogTitle>{t('admin.ads.deleteTitle')}</DialogTitle>
            <DialogContent>
              <p>Are you sure you want to delete "{deleteConfirm?.title}"?</p>
              <p className="text-sm text-gray-500 mt-2">
                {t('admin.cannotUndo')}
              </p>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDeleteConfirm(null)}>{t('navbar.cancel')}</Button>
              <Button
                variant="contained"
                color="error"
                onClick={() => handleDelete(deleteConfirm._id)}
              >
                {t('mySearch.deleteButton')}
              </Button>
            </DialogActions>
          </Dialog>
        </div>
      </div>
    </>
  );
};

export default AdminAds;
