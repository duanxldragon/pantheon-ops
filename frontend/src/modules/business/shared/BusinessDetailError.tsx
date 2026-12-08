import { Button, Result, Space } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { isForbiddenRequestError } from '../../../api/request';

interface BusinessDetailErrorProps {
  error: unknown;
  missing: boolean;
  missingText?: string;
  listPath: string;
  listLabel?: string;
  onRetry: () => void;
}

export default function BusinessDetailError({
  error,
  missing,
  missingText,
  listPath,
  listLabel,
  onRetry,
}: BusinessDetailErrorProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const forbidden = isForbiddenRequestError(error);
  const title = missingText ? '404' : t('common.notFound');

  return (
    <Result
      className="page-result"
      status={forbidden ? '403' : missing ? '404' : 'error'}
      title={forbidden ? '403' : missing ? title : t('common.loadFailed')}
      subTitle={
        forbidden ? t('common.forbidden') : missing ? missingText : t('common.loadFailedDesc')
      }
      extra={
        <Space wrap>
          <Button type="primary" onClick={() => navigate(listPath)}>
            {listLabel || t('common.back')}
          </Button>
          {!missing && !forbidden ? <Button onClick={onRetry}>{t('common.retry')}</Button> : null}
        </Space>
      }
    />
  );
}
