import { Button, Result, Space } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { isForbiddenRequestError } from '../../../api/request';

interface BusinessDetailErrorProps {
  readonly error: unknown;
  readonly missing: boolean;
  readonly missingText?: string;
  readonly listPath: string;
  readonly listLabel?: string;
  readonly onRetry: () => void;
}

export default function BusinessDetailError({
  error,
  missing,
  missingText,
  listPath,
  listLabel,
  onRetry,
}: Readonly<BusinessDetailErrorProps>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const forbidden = isForbiddenRequestError(error);

  let status: '403' | '404' | 'error' = 'error';
  let resultTitle = t('common.loadFailed');
  let subTitle: string | undefined = t('common.loadFailedDesc');

  if (forbidden) {
    status = '403';
    resultTitle = '403';
    subTitle = t('common.forbidden');
  } else if (missing) {
    status = '404';
    resultTitle = missingText ? '404' : t('common.notFound');
    subTitle = missingText;
  }

  return (
    <Result
      className="page-result"
      status={status}
      title={resultTitle}
      subTitle={subTitle}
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
