import React from 'react';
import PropTypes from 'prop-types';
import {Button} from '@jahia/moonstone';
import styles from './CommunityMcpConfig.module.scss';

// Actions of the page header: unsaved-changes indicator, Discard and Save. The header sits above the
// scrolling content, so it is always visible and never hides the focused control (WCAG 2.4.12).
// Save is never `disabled` (focus would be lost when it flips, WCAG 2.4.3); a click without changes
// reports "No changes to save" instead.
export const SaveBar = ({isDirty, hasChangesToDiscard, onSave, onDiscard, t}) => (
    <div className={styles.mcp_actions} role="region" aria-label={t('label.saveBar')}>
        {/* Persistent status container: the indicator appearing is announced (WCAG 4.1.3). */}
        <span role="status" data-testid="mcp-unsaved">
            {isDirty && <span className={styles.mcp_unsaved}>{t('label.unsavedChanges')}</span>}
        </span>
        {hasChangesToDiscard && (
            <Button type="button" size="big" variant="ghost" className={styles.mcp_headerBtn} label={t('label.discard')} onClick={onDiscard}/>
        )}
        <Button type="button" id="mcp-save" size="big" className={styles.mcp_headerBtn} label={t('label.save')} onClick={onSave}/>
    </div>
);

SaveBar.propTypes = {
    isDirty: PropTypes.bool.isRequired,
    hasChangesToDiscard: PropTypes.bool.isRequired,
    onSave: PropTypes.func.isRequired,
    onDiscard: PropTypes.func.isRequired,
    t: PropTypes.func.isRequired
};

// Outcome of a save, under the header and above the scrolling content: visible wherever the page is
// scrolled. Messages never time out (WCAG 2.2.3): success and info stay until the next edit or until
// dismissed, errors until dismissed or retried. Each status carries an `id`: its text is rendered in
// a new node, so the same message shown twice is announced twice.
export const SaveStatus = ({isSaving, status, onDismiss, t}) => {
    const isError = status?.kind === 'error';
    const politeText = status && !isError ? status.message : '';
    // "Saving…" is shown as well as announced (A11Y-6).
    const shownKind = isSaving ? 'info' : status?.kind;
    const isOutputShown = isSaving || Boolean(politeText);
    return (
        <div className={isSaving || status ? styles.mcp_statusRow : undefined} data-testid="mcp-save-status">
            <output aria-live="polite"
                    aria-atomic="true"
                    className={isOutputShown ? `${styles.mcp_alert} ${styles[`mcp_alert--${shownKind}`]}` : styles.mcp_visuallyHidden}
            >
                {isSaving ? t('label.saving') : politeText && <span key={status.id}>{politeText}</span>}
            </output>
            {isError && (
                <div key={status.id} role="alert" className={`${styles.mcp_alert} ${styles['mcp_alert--error']}`}>
                    <strong>{t('label.errorPrefix')}</strong> {status.message}
                    {status.detail && <> <span lang="en" className={styles.mcp_errorDetail}>{status.detail}</span></>}
                </div>
            )}
            {status && (
                <button type="button" className={`${styles.mcp_btn} ${styles['mcp_btn--small']}`} onClick={onDismiss}>
                    {t('label.dismiss')}
                </button>
            )}
        </div>
    );
};

SaveStatus.propTypes = {
    isSaving: PropTypes.bool.isRequired,
    status: PropTypes.shape({id: PropTypes.number, kind: PropTypes.string, message: PropTypes.string, detail: PropTypes.string}),
    onDismiss: PropTypes.func.isRequired,
    t: PropTypes.func.isRequired
};
