import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState, Button } from '../components/ui';
import { t as $t } from '../i18n';


export default function NotFound() {
  return <div className="card"><EmptyState icon={Compass} title={$t("Page not found")} description={$t("The page you're looking for doesn't exist or you don't have access to it.")} action={<Link to="/"><Button>{$t("Back to dashboard")}</Button></Link>} /></div>;
}
