import React from "react"

import { useStorage } from "@plasmohq/storage/hook"

import { StorageKey, UserAction, type UserPreferences } from "~constants"
import { t, useI18n } from "~lib/i18n"

interface AnnotateOnLoadOptionProps {
  communicateWithContentScript: (
    action: UserAction,
    data?: UserPreferences
  ) => void
  disabled?: boolean
}

const AnnotateOnLoadOption: React.FC<AnnotateOnLoadOptionProps> = ({
  communicateWithContentScript,
  disabled = false
}) => {
  useI18n()

  const [autoAnnotate, setAutoAnnotate] = useStorage<boolean>(
    StorageKey.autoAnnotate,
    false
  )

  const handleAutoAnnotateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isChecked = e.target.checked
    setAutoAnnotate(isChecked)
    communicateWithContentScript(UserAction.UpdateOptions, {
      autoAnnotate: isChecked
    })
  }

  return (
    <div
      className={`option-row option-row-last${disabled ? " is-disabled" : ""}`}
      title={t("annotateOnLoadTooltip")}>
      <span className="text-strong" style={{ fontSize: "13px" }}>
        {t("annotateOnLoadTitle")}
      </span>
      <label className="switch">
        <input
          type="checkbox"
          disabled={disabled}
          checked={autoAnnotate}
          onChange={handleAutoAnnotateChange}
        />
        <span className="switch-slider"></span>
      </label>
    </div>
  )
}

export default AnnotateOnLoadOption
