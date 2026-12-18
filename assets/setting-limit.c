#include "hookapi.h"

// Teaching handler after owner-setting. Only the final byte is a level (0..9).
int64_t hook(uint32_t ctx)
{
    _g(1,1);
    uint8_t destination[20];
    if (ctx || otxn_type()!=ttINVOKE) return accept(0,0,0);
    int64_t route=otxn_field((uint32_t)destination,20,sfDestination);
    if (route==20) return accept(0,0,0);
    if (route!=DOESNT_EXIST) return rollback(0,0,1100);
    uint8_t key[32]={0}, record[9];
    key[31]=1;
    if (state((uint32_t)record,9,(uint32_t)key,32)!=9 || record[0]!=1)
        return rollback(0,0,1101);
    if (record[8]>9) return rollback(0,0,1102);
    return accept(0,0,0);
}
