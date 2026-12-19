import {ClientSecretCredential} from '@azure/identity';

const TENANT_ID='612732e3-3106-4741-b2e5-97989eccbfd1';
const APPROVERS_GROUP='12bbfe84-b664-4f71-af10-a41c017ac01d';
const GUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Fail closed: an authenticated SWA principal is not automatically a club member.
// Only the configured Entra group can authorize reservation decisions.
export async function isApprover(req,context){
  try {
    const encoded=req.headers.get('x-ms-client-principal');
    if(!encoded)return false;
    const principal=JSON.parse(Buffer.from(encoded,'base64').toString('utf8'));
    if(principal.identityProvider!=='aad'||!principal.userRoles?.includes('authenticated'))return false;
    // SWA userId is an identity-provider subject and must not be assumed to be an
    // Entra object ID. Require a verified oid claim explicitly provided by SWA.
    const ids=(principal.claims||[]).filter(c=>['http://<scrubbed-url-domain>/identity/claims/objectidentifier','oid'].includes(c.typ)).map(c=>c.val);
    const tenants=(principal.claims||[]).filter(c=>['http://<scrubbed-url-domain>/identity/claims/tenantid','tid'].includes(c.typ)).map(c=>c.val);
    if(ids.length!==1||!GUID.test(ids[0])||tenants.length!==1||tenants[0].toLowerCase()!==TENANT_ID)return false;
    const {GRAPH_TENANT_ID,GRAPH_CLIENT_ID,GRAPH_CLIENT_SECRET}=process.env;
    if(GRAPH_TENANT_ID!==TENANT_ID||!GRAPH_CLIENT_ID||!GRAPH_CLIENT_SECRET)return false;
    const credential=new ClientSecretCredential(GRAPH_TENANT_ID,GRAPH_CLIENT_ID,GRAPH_CLIENT_SECRET);
    const access=await credential.getToken('https://<scrubbed-url-domain>/.default');
    const response=await fetch(`https://<scrubbed-url-domain>/v1.0/users/$%7Bids[0]%7D/checkMemberGroups%60,%7B
      method:'POST',headers:{Authorization:`Bearer ${access.token}`,'Content-Type':'application/json'},
      body:JSON.stringify({groupIds:[APPROVERS_GROUP]})
    });
    if(!response.ok){context?.error('Group authorization failed',response.status);return false}
    const data=await response.json();
    return Array.isArray(data.value)&&data.value.some(x=>x.toLowerCase()===APPROVERS_GROUP);
  } catch(e){context?.error('Group authorization unavailable',e.message);return false}
}
