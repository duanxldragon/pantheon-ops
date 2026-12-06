import { useLocation } from 'react-router-dom';
import FileLibraryPage from './FileLibraryPage';
import DistributionTaskList from './DistributionTaskList';

export default function FiledistList() {
  const location = useLocation();
  return location.pathname.endsWith('/files') ? <FileLibraryPage /> : <DistributionTaskList />;
}
