import ZoomInOutlined from "@mui/icons-material/ZoomInOutlined";
import { ListItem, ListItemIcon, ListItemText } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNumberSettingField } from "../../../hooks/useNumberSettingField";
import NumberSpinnerSettingItem from "../../ui/NumberSpinnerSettingItem";

/**
 * Loupe setting component.
 */
export default function LoupeSettingsItem() {
  const { t } = useTranslation();
  const zoom = useNumberSettingField("reader.comic.loupe.zoom");
  const radius = useNumberSettingField("reader.comic.loupe.radius");

  return (
    <>
      <ListItem>
        <ListItemIcon>
          <ZoomInOutlined />
        </ListItemIcon>
        <ListItemText
          primary={t("settings.reader.loupe.title")}
          secondary={t("settings.reader.loupe.description")}
          slotProps={{ secondary: { sx: { whiteSpace: "pre-wrap" } } }}
        />
      </ListItem>

      <NumberSpinnerSettingItem
        {...zoom}
        sx={{ paddingLeft: 9 }}
        primaryText={t("settings.reader.loupe.zoom")}
        secondaryText={t("settings.reader.loupe.zoom-description")}
        secondaryTextSx={{ whiteSpace: "pre-wrap" }}
        step={0.1}
        inputSx={{ minWidth: "200px" }}
      />

      <NumberSpinnerSettingItem
        {...radius}
        sx={{ paddingLeft: 9 }}
        primaryText={t("settings.reader.loupe.radius")}
        secondaryText={t("settings.reader.loupe.radius-description")}
        secondaryTextSx={{ whiteSpace: "pre-wrap" }}
        step={10}
        inputSx={{ minWidth: "200px" }}
      />
    </>
  );
}
