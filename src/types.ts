export type Outlet={id:string;name:string;code:string;is_active:boolean};
export type ProductVariant={id:string;sku:string;barcode:string|null;variant_name:string;product_id:string;brand_id:string;product_name:string;category:string|null;brand_name:string};
export type Price={variant_id:string;selling_price:number|string;effective_from:string;effective_until:string|null};
export type Balance={variant_id:string;outlet_id:string;available_qty:number};
export type CartLine={variant:ProductVariant;quantity:number};
export type Session={id:string;outlet_id:string;cashier_user_id:string;opening_cash:number|string;opened_at:string;status:'open'|'closed'};
