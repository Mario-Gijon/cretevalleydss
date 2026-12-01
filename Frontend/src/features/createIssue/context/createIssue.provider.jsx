import { useAuthContext } from "../../../context/auth/auth.context";
import { CreateIssueContext } from "./createIssue.context";
import { useCreateIssue } from "../hooks/useCreateIssue";

/**
 * Provider local del feature createIssue.
 *
 * Centraliza el estado compartido del wizard y lo expone
 * a los steps mediante contexto para reducir prop drilling.
 *
 * @param {Object} props Props del componente.
 * @param {*} props.children Contenido hijo.
 * @returns {JSX.Element}
 */
export const CreateIssueProvider = ({ children }) => {
  const { value } = useAuthContext();
  const storageKey = value.id ? `prevCreateIssueData:${value.id}` : null;
  return <AccountDraftProvider key={value.id} storageKey={storageKey}>{children}</AccountDraftProvider>;
};

function AccountDraftProvider({ storageKey, children }) {
  const createIssueState = useCreateIssue(storageKey);

  return (
    <CreateIssueContext.Provider value={createIssueState}>
      {children}
    </CreateIssueContext.Provider>
  );
}

export default CreateIssueProvider;
