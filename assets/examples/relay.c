#include "hookapi.h"

/* Disposable ledger exercise. Fixed amounts and recipients for a bounded test.
 * Record each emitted ID as pending, then mark that ID from its callback. */
int64_t hook(uint32_t context)
{
    (void)context;
    _g(1,1);
    if (otxn_type()!=ttPAYMENT) return accept(0,0,0);
    int64_t generation=otxn_generation();
    if (generation<0 || generation>1) return rollback(0,0,10);
    uint8_t owner[20], dest[20];
    if (hook_account((uint32_t)owner,20)!=20 ||
        otxn_field((uint32_t)dest,20,sfDestination)!=20) return rollback(0,0,11);
    for(uint32_t i=0; _g(2,21),i<20; ++i)
        if(owner[i]!=dest[i]) return accept(0,0,0);
    uint32_t count=generation==0?2:1;
    if (etxn_reserve(count)!=count) return rollback(0,0,12);
    for(uint32_t i=0; _g(3,3),i<count; ++i){
        uint8_t partial[34], prepared[512], id[32], pending=1;
        partial[0]=0x12; partial[1]=0; partial[2]=0; partial[3]=0x61;
        partial[4]=0x40;
        for(uint32_t k=5; _g(4,14),k<11; ++k) partial[k]=0;
        partial[11]=generation==1?25:(i==0?100:50);
        partial[12]=0x83; partial[13]=20;
        uint8_t key=i==0?'a':'b';
        if(hook_param((uint32_t)(partial+14),20,(uint32_t)&key,1)!=20)
            return rollback(0,0,13);
        int64_t n=prepare((uint32_t)prepared,512,(uint32_t)partial,34);
        if(n<1 || n>512 || emit((uint32_t)id,32,(uint32_t)prepared,(uint32_t)n)!=32)
            return rollback(0,0,14);
        if(state_set((uint32_t)&pending,1,(uint32_t)id,32)!=1) return rollback(0,0,15);
    }
    return accept(0,0,0);
}

int64_t cbak(uint32_t reason)
{
    _g(5,1);
    uint8_t id[32], status;
    if(reason || otxn_id((uint32_t)id,32,0)!=32 ||
       state((uint32_t)&status,1,(uint32_t)id,32)!=1 || status!=1)
        return accept(0,0,20);
    status=2;
    if(state_set((uint32_t)&status,1,(uint32_t)id,32)!=1) return accept(0,0,21);
    return accept(0,0,0);
}
