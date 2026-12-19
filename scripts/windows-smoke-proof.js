'use strict';
// Shared proof rules for both clean-install smoke tests and upgrade tests.
function smokeEnvironment(profile,nonce,source=process.env){
 const env={...source};
 for(const key of Object.keys(env))if(/^(ELECTRON_RUN_AS_NODE|ELECTRON_NO_ASAR|NODE_OPTIONS|NODE_PATH|ALM_DATA_DIR|ALM_IMAGES_DIR|ALM_CONFIG_KEY|ALM_SESSION_TOKEN|ALM_TEST_PROFILE|ALM_RELEASE_SMOKE|ALM_RELEASE_PROFILE|ALM_RELEASE_NONCE)$/i.test(key))delete env[key];
 return {...env,ALM_RELEASE_SMOKE:'1',ALM_RELEASE_PROFILE:profile,ALM_RELEASE_NONCE:nonce};
}
function validateProof(value,{nonce,phase,version,expectedCount,electron}){if(value?.status!=='passed'||value.nonce!==nonce||value.phase!==phase||value.version!==version||value.packaged!==true||!value.ui||!Number.isSafeInteger(expectedCount)||value.catalogueCount!==expectedCount||electron&&value.runtime?.electron!==electron||value.episodesSeen!==3||value.imported!==1||!value.backup||phase==='verify'&&value.persistence!==true)throw Error('Résultat de démarrage absent ou incohérent.');return value;}
module.exports={smokeEnvironment,validateProof};
