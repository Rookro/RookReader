import FontDownloadOutlined from "@mui/icons-material/FontDownloadOutlined";
import FormatSize from "@mui/icons-material/FormatSize";
import { Box } from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../../../bindings/api";
import { useAppDispatch, useAppSelector } from "../../../../../store/store";
import { useNumberSettingField } from "../../../hooks/useNumberSettingField";
import { defaultSettings } from "../../../settingsStore";
import { updateSettings } from "../../../slice";
import AutocompleteSettingItem from "../../ui/AutocompleteSettingItem";
import NumberSpinnerSettingItem from "../../ui/NumberSpinnerSettingItem";

const defaultFont = "default-font";

/**
 * Font settings component.
 */
export default function FontSettings() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const readerSettings = useAppSelector((state) => state.settings.reader);
  const [fonts, setFonts] = useState<string[]>([]);
  const fontSize = useNumberSettingField("reader.novel.fontSize");

  const handleFontChanged = useCallback(
    async (value: string) => {
      debug(`Font family of novel reader changed: ${value}`);
      await dispatch(updateSettings({ key: "reader", value: { novel: { fontFamily: value } } }));
    },
    [dispatch],
  );

  useEffect(() => {
    const initFonts = async () => {
      try {
        const fonts = await api.getFonts();
        setFonts(fonts);
      } catch (error) {
        // The list stays empty; the current font stays selectable.
        debug(`Failed to fetch fonts for settings: ${error}`);
      }
    };
    initFonts();
  }, []);

  const fontOptions = useMemo(() => {
    const options = [
      { label: t("settings.reader.font.default-font-name"), value: defaultFont },
      ...fonts.map((font) => ({ label: font, value: font })),
    ];

    const currentValue = readerSettings.novel.fontFamily;
    if (currentValue && !options.some((opt) => opt.value === currentValue)) {
      options.push({ label: currentValue, value: currentValue });
    }

    return options;
  }, [fonts, t, readerSettings.novel.fontFamily]);

  return (
    <>
      <AutocompleteSettingItem
        icon={<FontDownloadOutlined />}
        primaryText={t("settings.reader.font.title")}
        options={fontOptions}
        value={readerSettings.novel.fontFamily}
        onChange={handleFontChanged}
        renderOption={(props, option) => (
          <Box component="li" {...props} sx={{ fontFamily: option.value }}>
            {option.label}
          </Box>
        )}
        noOptionsText={t("settings.ui.autocomplete.no-options")}
      />
      <NumberSpinnerSettingItem
        {...fontSize}
        icon={<FormatSize />}
        primaryText={t("settings.reader.font-size.title")}
        step={0.5}
        onValueCommitted={(value) => {
          debug(
            `Font size of novel reader changed: ${value ?? defaultSettings.reader.novel.fontSize}`,
          );
          return fontSize.onValueCommitted(value);
        }}
        inputSx={{ minWidth: "200px" }}
        unit="px"
      />
    </>
  );
}
