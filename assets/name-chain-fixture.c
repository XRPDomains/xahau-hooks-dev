#include "hookapi.h"

// Disposable standalone fixture. Replace before exercising any project handler.
int64_t hook(uint32_t ctx) {
    _g(1,1);
    uint8_t sender[20], self[20], dest[20], value[32]={0}, key[32], token[32];
    if (ctx || otxn_type()!=ttINVOKE ||
        otxn_field((uint32_t)dest,20,sfDestination)!=DOESNT_EXIST ||
        otxn_field((uint32_t)sender,20,sfAccount)!=20 ||
        hook_account((uint32_t)self,20)!=20) return rollback(0,0,1);
    for (int i=0; _g(2,21),i<20;i++)
        if(sender[i]!=self[i]) return rollback(0,0,2);
    if (otxn_param((uint32_t)value,20,(uint32_t)"sender",6)!=20)
        return rollback(0,0,3);
#define PUT(LABEL,DATA) \
    if (util_sha512h((uint32_t)key,32,(uint32_t)LABEL,sizeof(LABEL)-1)!=32 || \
        state_set((uint32_t)DATA,32,(uint32_t)key,32)!=32) return rollback(0,0,4)
    PUT("alice.xah:root",value);
    PUT("bravo.xah:root",value);
    if (otxn_param((uint32_t)token,32,(uint32_t)"alice",5)!=32) return rollback(0,0,5);
    PUT("alice.xah:token",token);
    if (otxn_param((uint32_t)token,32,(uint32_t)"bravo",5)!=32) return rollback(0,0,6);
    PUT("bravo.xah:token",token);
    return accept(0,0,0);
}
